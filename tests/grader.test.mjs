import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

import {
  BIOS200_RUBRIC,
  TOTAL_RUBRIC_POINTS,
  DEFAULT_CONFIG,
  GEMINI_MODELS,
  getLetterGrade,
} from '../src/data/rubric.js';
import { createSamplePapers } from '../src/data/samplePapers.js';
import {
  parseDocxAppXml,
  parseDocxCoreXml,
  parseDocxDocumentXml,
  detectStudentName,
} from '../src/utils/documentParser.js';
import { runLayer1Analysis } from '../src/utils/complianceAndForensics.js';
import { runLayer2Analysis } from '../src/utils/pechenikLinter.js';
import {
  runWritingConsistencyAnalysis,
  checkEtAlItalicConsistency,
} from '../src/utils/writingConsistency.js';
import {
  VERIFICATION_STATUS,
  reconstructOpenAlexAbstract,
  stripJatsXml,
  classifyVerificationResult,
} from '../src/utils/sourceVerifier.js';
import { runStylometryAnalysis } from '../src/utils/stylometry.js';
import {
  computeDeterministicBaseline,
  buildGeminiRequestBody,
  buildGeminiGradingPrompt,
  normalizeGeminiResponse,
} from '../src/utils/geminiGrader.js';
import {
  generateStudentMarkdownReport,
  generateBatchCsv,
  computeEffectiveScores,
  describeGradeSource,
} from '../src/utils/exporters.js';

test('BIOS200 Master Rubric totals exactly 140 points and grading scale matches', () => {
  const sum = BIOS200_RUBRIC.reduce((acc, s) => acc + s.maxPoints, 0);
  assert.equal(sum, TOTAL_RUBRIC_POINTS);
  assert.equal(sum, 140);

  for (const sec of BIOS200_RUBRIC) {
    const critSum = sec.criteria.reduce((a, c) => a + c.maxPoints, 0);
    assert.equal(critSum, sec.maxPoints, `Section ${sec.title} criteria must sum to ${sec.maxPoints}`);
  }

  assert.equal(getLetterGrade(140).letter, 'A');
  assert.equal(getLetterGrade(126).letter, 'A');
  assert.equal(getLetterGrade(125).letter, 'B');
  assert.equal(getLetterGrade(112).letter, 'B');
  assert.equal(getLetterGrade(100).letter, 'C');
  assert.equal(getLetterGrade(80).letter, 'D');
  assert.equal(getLetterGrade(65).letter, 'Incomplete');
  assert.deepEqual(
    GEMINI_MODELS.map((m) => m.id),
    ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-neon'],
  );
});

test('Sample Paper 1 (Maya Lin): passes word count, 6 sections, permits Biblical quotes, zero scientific quotes, zero Pechenik errors', () => {
  const [maya] = createSamplePapers();
  const l1 = runLayer1Analysis(maya, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const stylo = runStylometryAnalysis(l1, l2, {});
  const baseline = computeDeterministicBaseline(maya, l1, l2, {}, stylo, DEFAULT_CONFIG);

  assert.ok(
    l1.split.manuscriptWordCount >= 2000,
    `Maya Lin manuscript word count (${l1.split.manuscriptWordCount}) must be >= 2000`,
  );
  assert.equal(l1.wordCountMeetsMin, true);
  assert.equal(l1.sectionCheck.allPresent, true);
  assert.equal(l1.quotes.scientificQuotes.length, 0);
  assert.ok(l1.quotes.permittedBiblicalQuotes.length >= 2, 'Should recognize permitted Biblical quotes');
  assert.equal(l2.inTextErrors.length, 0, `Unexpected in-text errors: ${JSON.stringify(l2.inTextErrors)}`);
  assert.equal(l2.referenceListErrors.length, 0, `Unexpected ref errors: ${JSON.stringify(l2.referenceListErrors)}`);
  assert.equal(l2.bioNamingErrors.length, 0, `Unexpected bio naming errors: ${JSON.stringify(l2.bioNamingErrors)}`);
  assert.equal(l2.crossCheck.unusedReferences.length, 0);
  assert.equal(l2.crossCheck.orphanCitations.length, 0);
  assert.equal(l2.references.length, 11);
  assert.equal(stylo.reviewPriority, 'Low');
  assert.equal(baseline.totalScore, 140);
  assert.equal(baseline.letterGrade, 'A');
});

test('Sample Paper 2 (Marcus Vance): triggers compliance, quotes, forensics, Pechenik, naming, unused ref, orphan citation, and High Review Priority', () => {
  const [, marcus] = createSamplePapers();
  const l1 = runLayer1Analysis(marcus, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);

  assert.ok(l1.split.manuscriptWordCount < 2000, `Expected <2000 words, got ${l1.split.manuscriptWordCount}`);
  assert.equal(l1.wordCountMeetsMin, false);
  assert.ok(l1.quotes.scientificQuotes.length >= 2, 'Should flag scientific direct quotes');
  assert.equal(l1.quotes.permittedBiblicalQuotes.length, 1, 'Should permit Psalm 19:1 Biblical quote');

  // File forensics checks
  const anomalyCodes = l1.forensics.anomalies.map((a) => a.code);
  assert.ok(anomalyCodes.includes('low_edit_time') || l1.forensics.metadata.totalTimeMinutes === 6);
  assert.ok(anomalyCodes.includes('zero_width_chars'), 'Should detect U+200B zero-width space');
  assert.ok(anomalyCodes.includes('leftover_markdown'), 'Should detect ** and ### markdown');

  // Pechenik checks
  assert.ok(l2.inTextErrors.length >= 4, `Expected >=4 in-text errors, got ${l2.inTextErrors.length}`);
  assert.ok(l2.referenceListErrors.length >= 10, `Expected >=10 ref list errors, got ${l2.referenceListErrors.length}`);
  assert.equal(l2.hasExplicitTypeDistinction, false);

  // Biological naming: flags House Mouse and un-italicized Escherichia coli, does NOT flag California sea lion
  const bioTerms = l2.bioNamingErrors.map((e) => e.term);
  assert.ok(bioTerms.includes('House Mouse'), `Expected House Mouse flagged, got ${JSON.stringify(bioTerms)}`);
  assert.ok(bioTerms.includes('Escherichia coli'), `Expected Escherichia coli flagged, got ${JSON.stringify(bioTerms)}`);
  assert.ok(!bioTerms.some((t) => /california/i.test(t)), 'Must NOT flag proper noun California sea lion');

  // Bidirectional cross-check
  assert.ok(
    l2.crossCheck.unusedReferences.some((r) => r.firstAuthorLast === 'Silva'),
    'Silva (2020) should be flagged as unused reference',
  );
  assert.ok(
    l2.crossCheck.orphanCitations.some((c) => c.firstAuthor === 'Patel'),
    '(Patel et al., 2022) should be flagged as orphan in-text citation',
  );

  // Stylometry & High Review Priority
  const stylo = runStylometryAnalysis(l1, l2, {});
  assert.ok(stylo.academicCliches.length >= 5, 'Should detect AI academic clichés');
  assert.ok(stylo.faithCliches.length >= 2, 'Should detect Faith & Science clichés');
  assert.equal(stylo.reviewPriority, 'High');
});

test('Manual bibliography split override recalculates manuscript word count cleanly', () => {
  const [maya] = createSamplePapers();
  const autoL1 = runLayer1Analysis(maya, DEFAULT_CONFIG, null);
  const shiftedL1 = runLayer1Analysis(maya, DEFAULT_CONFIG, autoL1.split.detectedSplitIndex - 2);
  assert.equal(shiftedL1.split.isManualOverride, true);
  assert.ok(shiftedL1.split.manuscriptWordCount < autoL1.split.manuscriptWordCount);
});

test('Layer 3 Source Verifier strictly distinguishes all 5 classification statuses and reconstructs abstracts', () => {
  const reconstructed = reconstructOpenAlexAbstract({
    Microglia: [0],
    respond: [1],
    to: [2],
    'acetate.': [3],
  });
  assert.equal(reconstructed, 'Microglia respond to acetate.');
  assert.equal(stripJatsXml('<jats:title>Abstract</jats:title><jats:p>Test &amp; check.</jats:p>'), 'Test & check.');

  const ref = {
    id: 'ref-1',
    firstAuthorLast: 'Erny',
    year: 2021,
    title: 'Microbiota-derived acetate enables the metabolic fitness of the brain innate immune system during health and disease',
    volume: '33',
    pages: '2260-2276',
    doi: '10.1016/j.cmet.2021.10.010',
  };

  // 1. Verified
  const rVerified = classifyVerificationResult(
    ref,
    {
      doiRecord: {
        sourceApi: 'CrossRef',
        title: ref.title,
        authors: [{ family: 'Erny' }],
        firstAuthorFamily: 'Erny',
        year: 2021,
        journal: 'Cell Metabolism',
        volume: '33',
        pages: '2260-2276',
        isPeerReviewed: true,
        abstract: 'Real abstract',
        inferredArticleKind: 'primary',
      },
    },
    10,
    2026,
  );
  assert.equal(rVerified.status, VERIFICATION_STATUS.VERIFIED);

  // 2. Verified — Out of Date
  const rOld = classifyVerificationResult(
    { ...ref, year: 2011 },
    {
      doiRecord: {
        sourceApi: 'CrossRef',
        title: ref.title,
        authors: [{ family: 'Erny' }],
        firstAuthorFamily: 'Erny',
        year: 2011,
        journal: 'Cell Metabolism',
        isPeerReviewed: true,
      },
    },
    10,
    2026,
  );
  assert.equal(rOld.status, VERIFICATION_STATUS.OUT_OF_DATE);

  // 3. Metadata Mismatch / Partially Fabricated
  const rMismatch = classifyVerificationResult(
    { ...ref, firstAuthorLast: 'Kowalski', title: 'Neural stem cell plasticity under sleep deprivation' },
    {
      doiRecord: {
        sourceApi: 'CrossRef',
        title: 'Inhibition of inflammatory microglia by dietary fiber and short-chain fatty acids',
        authors: [{ family: 'Caetano-Silva' }],
        firstAuthorFamily: 'Caetano-Silva',
        year: 2023,
        journal: 'Scientific Reports',
        isPeerReviewed: true,
      },
    },
    10,
    2026,
  );
  assert.equal(rMismatch.status, VERIFICATION_STATUS.MISMATCH);

  // 4. Confirmed Fabricated / Likely AI-Generated
  const rFabricated = classifyVerificationResult(
    { ...ref, doi: '10.1038/s41593-024-99812-x' },
    { doiRecord: null, searchRecord: null, doiNotFound: true, apiErrors: [] },
    10,
    2026,
  );
  assert.equal(rFabricated.status, VERIFICATION_STATUS.FABRICATED);

  // 5. Unverifiable (Manual Check Needed)
  const rUnverifiable = classifyVerificationResult(
    { ...ref, doi: null },
    { doiRecord: null, searchRecord: null, doiNotFound: false, apiErrors: ['Network offline'] },
    10,
    2026,
  );
  assert.equal(rUnverifiable.status, VERIFICATION_STATUS.UNVERIFIABLE);
});

test('Gemini request payload omits deprecated sampling params and normalizes structured JSON response', () => {
  const [maya] = createSamplePapers();
  const l1 = runLayer1Analysis(maya, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const stylo = runStylometryAnalysis(l1, l2, {});
  const baseline = computeDeterministicBaseline(maya, l1, l2, {}, stylo, DEFAULT_CONFIG);

  const prompt = buildGeminiGradingPrompt(maya, l1, l2, {}, stylo, DEFAULT_CONFIG);
  assert.ok(prompt.includes('BIOS 200 MASTER RUBRIC'));
  const body = buildGeminiRequestBody(prompt);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal('temperature' in body.generationConfig, false);
  assert.equal('top_p' in body.generationConfig, false);
  assert.equal('top_k' in body.generationConfig, false);

  const normalized = normalizeGeminiResponse(
    {
      rubric_scores: {
        sections: [
          { section_id: 'abstract', earned_points: 19, rationale: 'Clear synthesis' },
          { section_id: 'introduction', earned_points: 19, rationale: 'Inverted pyramid' },
          { section_id: 'body', earned_points: 38, rationale: 'Strong primary integration' },
          { section_id: 'discussion', earned_points: 19, rationale: 'Concrete gaps' },
          { section_id: 'faith_science', earned_points: 19.5, rationale: 'Thoughtful exegesis' },
          { section_id: 'bibliography', earned_points: 20, rationale: 'Strict Pechenik' },
        ],
      },
      academic_integrity_findings: [],
      scientific_accuracy_findings: [],
      deduction_breakdown: [
        { category: 'Body Synthesis', rubric_section: 'Body Paragraphs: Themes 1 & 2', points_deducted: 2, explanation: 'Minor depth expansion possible' },
      ],
      ai_signals_and_verification_questions: {
        review_priority: 'Low',
        objective_signals: ['Natural drafting pattern'],
        verification_questions: ['Q1', 'Q2', 'Q3', 'Q4'],
      },
      student_feedback: {
        major_strengths: 'Excellent synthesis.',
        highest_priority_revisions: 'Minor expansion.',
        encouraging_closing: 'Great work!',
      },
    },
    baseline,
  );
  assert.equal(normalized.totalScore, 134.5);
  assert.equal(normalized.letterGrade, 'A');
});

test('Real .docx XML parsing (docProps + word/document.xml) works on attached BIOS200 rubric docx', () => {
  const docxPath = '/home/antigravity/upload/507f58e4-8097-4ef8-bc88-69d55f4d0000/BIOS200_Review_Paper_Master_Rubric_Student.docx';
  if (fs.existsSync(docxPath)) {
    const xmlJson = execFileSync('python3', [
      '-c',
      `import zipfile, json
with zipfile.ZipFile(${JSON.stringify(docxPath)}) as z:
    out = {k: z.read(k).decode('utf-8', 'ignore') for k in ['docProps/app.xml', 'docProps/core.xml', 'word/document.xml'] if k in z.namelist()}
print(json.dumps(out))`,
    ]).toString('utf-8');
    const xmls = JSON.parse(xmlJson);
    const appMeta = parseDocxAppXml(xmls['docProps/app.xml']);
    const coreMeta = parseDocxCoreXml(xmls['docProps/core.xml']);
    const paras = parseDocxDocumentXml(xmls['word/document.xml']);
    assert.ok(paras.length > 50, 'Should extract paragraphs from real .docx XML');
    assert.equal(typeof appMeta.totalTimeMinutes === 'number' || appMeta.totalTimeMinutes === null, true);
    assert.equal(typeof coreMeta.revision === 'number' || coreMeta.revision === null, true);
  }

  assert.equal(detectStudentName('Student: Elena Morales\nAbstract\n...', 'file.docx'), 'Elena Morales');
  assert.equal(detectStudentName('Abstract\n...', 'Smith_Jordan_BIOS200_Review_Paper.pdf'), 'Smith Jordan');
});

test('Markdown and CSV exporters produce valid complete reports with inline point overrides', () => {
  const [maya, marcus] = createSamplePapers();
  const buildFull = (raw) => {
    const layer1 = runLayer1Analysis(raw, DEFAULT_CONFIG);
    const layer2 = runLayer2Analysis(layer1);
    const stylometry = runStylometryAnalysis(layer1, layer2, {});
    const grading = computeDeterministicBaseline(raw, layer1, layer2, {}, stylometry, DEFAULT_CONFIG);
    return { ...raw, layer1, layer2, verifications: {}, stylometry, grading, pointOverrides: {} };
  };

  const st1 = buildFull(maya);
  const st2 = buildFull(marcus);
  st1.pointOverrides = { abstract: 18 };
  const eff = computeEffectiveScores(st1.grading, st1.pointOverrides);
  assert.equal(eff.totalScore, 138);

  const md = generateStudentMarkdownReport(st1, DEFAULT_CONFIG);
  assert.ok(md.includes('Maya Lin'));
  assert.ok(md.includes('138 / 140'));
  assert.ok(md.includes('## A. Overall Assignment Compliance'));
  assert.ok(md.includes('## B. Detailed Reference Verification'));
  assert.ok(md.includes('## C. Detailed Error List'));
  assert.ok(md.includes('## D. Final Point Deduction Summary'));
  assert.ok(md.includes('## E. Student-Facing Feedback'));

  const csv = generateBatchCsv([st1, st2], DEFAULT_CONFIG);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes('Maya Lin'));
  assert.ok(lines[2].includes('Marcus Vance'));
});

test('Section 6 writing consistency & et al. italicization exception (consistent OK, alternating deducts)', () => {
  const secMap = { 0: 'body', 1: 'body' };

  // Consistently italicized -> NO alternation
  const allItalic = checkEtAlItalicConsistency(
    [
      { index: 0, text: 'Exercise helps (Smith et al., 2022).', italicSpans: [{ text: 'et al.', start: 22, end: 28 }] },
      { index: 1, text: 'Cortisol drops (Jones et al., 2023).', italicSpans: [{ text: 'et al.', start: 22, end: 28 }] },
    ],
    secMap,
  );
  assert.equal(allItalic.isAlternating, false);

  // Consistently non-italicized -> NO alternation
  const allPlain = checkEtAlItalicConsistency(
    [
      { index: 0, text: 'Exercise helps (Smith et al., 2022).', italicSpans: [] },
      { index: 1, text: 'Cortisol drops (Jones et al., 2023).', italicSpans: [] },
    ],
    secMap,
  );
  assert.equal(allPlain.isAlternating, false);

  // Alternates between italicized and non-italicized -> DEDUCT!
  const mixed = checkEtAlItalicConsistency(
    [
      { index: 0, text: 'Exercise helps (Smith et al., 2022).', italicSpans: [{ text: 'et al.', start: 22, end: 28 }] },
      { index: 1, text: 'Cortisol drops (Jones et al., 2023).', italicSpans: [] },
    ],
    secMap,
  );
  assert.equal(mixed.isAlternating, true);

  // Full writing consistency scan catches spelling, acronym alternation, US/UK mixing, hyphenation, and duplicated paragraph
  const mockPaper = {
    fileName: 'test.docx',
    fileType: 'docx',
    studentName: 'Test Student',
    metadata: { fileType: 'docx' },
    rawText: [
      'Abstract',
      'Postpartum depression (PPD) is characterized by inflammation and hormonal imbalance.',
      'Introduction',
      'Postpartum depression (PPD) affects mothers. Women are characterised by excessive inflamation and pro-inflammatory cytokines. Studies also report proinflammatory markers in the the third trimester and 3rd month. Postpartum depression occurs frequently, postpartum depression alters sleep, and postpartum depression impacts bonding while PPD requires care.',
      'Theme 1',
      'Structured exercise programs may ease low mood and stress in late pregnancy and the first year after birth, possibly by shifting cortisol release, stress hormone feedback, serotonin signaling, and inflammation across several body systems.',
      'Conclusion',
      'Structured exercise programs may ease low mood and stress in late pregnancy and the first year after birth, possibly by shifting cortisol release, stress hormone feedback, serotonin signaling, and inflammation across several body systems.',
      'Bibliography',
      'Smith, J. 2022. Sample study. Science 375: 100-105. https://doi.org/10.1126/science.0000001',
    ].join('\n\n'),
  };

  const l1 = runLayer1Analysis(mockPaper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const wc = runWritingConsistencyAnalysis(l1, l2);

  assert.ok(wc.spellingErrors.some((e) => /inflamation/i.test(e.original)), 'Should catch misspelled "inflamation"');
  assert.ok(wc.spellingErrors.some((e) => /the the/i.test(e.original)), 'Should catch duplicated word "the the"');
  assert.ok(wc.acronymErrors.some((e) => /PPD/.test(e.original)), 'Should catch alternating between full term and PPD');
  assert.ok(wc.consistencyErrors.some((e) => /characterised/i.test(e.original)), 'Should catch US/UK spelling mixing');
  assert.ok(wc.consistencyErrors.some((e) => /pro-inflammatory/i.test(e.original)), 'Should catch hyphenation mixing');
  assert.ok(wc.consistencyErrors.some((e) => /Near-verbatim duplicated paragraph/i.test(e.explanation)), 'Should catch duplicated paragraph');
});

test('PDF regression: handles narrative citations, wrapped multi-line author lists, page numbers, year mismatch, and duplicate DOIs', () => {
  const paper = {
    fileName: 'paper.pdf',
    fileType: 'pdf',
    studentName: 'Jane Doe',
    metadata: { fileType: 'pdf' },
    rawText: [
      'Jane Doe',
      'Abstract',
      'This review covers how exercise relates to mood and stress biology after birth.',
      'Introduction',
      'Low mood is frequent around pregnancy (Meltzer-Brody et al., 2018). Mental illness adds to maternal mortality (Chalmers et al., 2021). Long-term stress reduces BDNF (Singh et al., 2023). Physical activity may help new mothers (Zhu et al., 2025), although earlier results were mixed (Susukida et al., 2020).',
      'Theme 1: Exercise and Mood',
      'Pooled analyses found lower symptom scores with exercise (Marconcin et al., 2021). A randomized trial found fewer severe cases in its exercise arm (Saccone et al., 2025). Teychenne et al. (2021) evaluated a program done at home (Teychenne et al., 2021).',
      'Theme 2: Biological Markers',
      'Inflammatory cytokines rose with symptom scores (Szpunar et al., 2021). Dhar et al. (2026) followed a large group of pregnant participants. Szpunar et al. (2021) focus on hormones, whereas Dhar et al. (2026) focus on inflammation and Hwang et al. (2024) report marker changes (Hwang et al. 2024).',
      'Integration',
      'Proverbs 17:22 says, "A cheerful heart is good medicine, but a crushed spirit dries up the bones."',
      'Conclusion',
      'Exercise may help mood after birth, but the biological links still need controlled trials.',
      'Bibliography',
      '12',
      'Chalmers, J., et al. 2021. Mums on the Move: A pilot randomised controlled trial of a',
      'home-based physical activity intervention for mothers at risk of postnatal depression.',
      'Midwifery 99: 102898. https://doi.org/10.1016/j.midw.2020.102898',
      'Dhar, P., O’Hely, M., Drummond, K., and Sominsky, L. 2026. Physical activity during pregnancy and perinatal depression risk: A population-based cohort study. Brain Behav. Immun. 136: 106784. https://doi.org/10.1016/j.bbi.2026.106784',
      'Hwang, D.J., Cho, J.Y., and Hyun, A.H. 2024. Contactless exercise intervention lowers the risk of postpartum depression. Sci. Rep. 14: 9780. https://doi.org/10.1038/s41598-024-60658-7',
      'Marconcin, P., Peralta, M., and Marques, A. 2021. Effects of exercise during pregnancy on postpartum depression: A systematic review of meta-analyses. Biology 10(12): 1331. https://doi.org/10.3390/biology10121331',
      'Meltzer-Brody, S., Howard, L.M., and Milgrom, J. 2018. Postpartum psychiatric disorders. Nat. Rev. Dis. Primers 4: 18022. https://doi.org/10.1038/nrdp.2018.22',
      'Saccone, G., Buonomo, G., and Locci, M. 2026. Exercise in Pregnancy and Risk of Postpartum Depression: A Randomised Controlled Trial. BJOG 133: 211–217. https://doi.org/10.1111/1471-0528.70010',
      '13',
      'Singh, B., Olds, T., Curtis, R., Dumuid, D., Virgara, R., Watson, A., Szeto, K., O\'Connor, E.,',
      'Ferguson, T., Eglitis, E., Miatke, A., Simpson, C.E.M., and Maher, C. 2023. Effectiveness of physical activity interventions for improving depression. Br. J. Sports Med. 57(18): 1203–1209. https://doi.org/10.1136/bjsports-2022-106195',
      'Susukida, R., Hamasaki, K., and Ando, H. 2020. Association of prenatal psychological distress and postpartum depression. Sci. Rep. 10: 6390. https://doi.org/10.1038/s41598-020-63268-1',
      'Szpunar, M.J., Malaktaris, A., and Lang, A.J. 2021. Are alterations in estradiol, cortisol, and inflammatory cytokines associated with depression? Brain Behav. Immun. Health 16: 100309. https://doi.org/10.1016/j.bbih.2021.100309',
      'Teychenne, M., G. Abbott, and K. Ball. 2021. Mums on the move: A pilot randomised controlled trial of a home-based physical activity intervention for mothers at risk of postnatal depression. Midwifery 93:102898. https://doi.org/10.1016/j.midw.2020.102898',
      'Zhu, Y., Yang, W., and Zhao, Y. 2025. Comparative effectiveness of non-pharmacological interventions for postpartum depression. Neuropsychiatr. Dis. Treat. 21: 2817–2834. https://doi.org/10.2147/NDT.S549504',
    ].join('\n\n'),
  };

  const l1 = runLayer1Analysis(paper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);

  assert.equal(l1.sectionCheck.allPresent, true, 'Should detect all 6 sections including Integration');
  assert.equal(l2.references.length, 11, `Should parse exactly 11 references without splitting Singh/Ferguson or page numbers; got ${l2.references.length}`);
  assert.equal(l1.quotes.permittedBiblicalQuotes.length, 1, 'Proverbs 17:22 quote should be permitted');
  assert.equal(l1.quotes.scientificQuotes.length, 0);

  // Dhar et al. (2026) narrative citation MUST match Dhar (2026) — NOT unused!
  const unusedAuthors = l2.crossCheck.unusedReferences.map((r) => `${r.firstAuthorLast} (${r.year})`);
  assert.deepEqual(
    unusedAuthors,
    ['Saccone (2026)'],
    `Only Saccone (2026) should be unused due to 2025 vs 2026 mismatch; got ${JSON.stringify(unusedAuthors)}`,
  );

  // Orphan citation should be ONLY (Saccone et al., 2025)
  const orphanLabels = l2.crossCheck.orphanCitations.map((c) => c.fullParen);
  assert.deepEqual(orphanLabels, ['(Saccone et al., 2025)']);

  // Duplicate DOI (Chalmers + Teychenne) and "et al." in bibliography should both be flagged
  assert.ok(
    l2.referenceListErrors.some((e) => e.rule === 'duplicate_doi'),
    'Should flag duplicate DOI shared by Chalmers and Teychenne',
  );
  assert.ok(
    l2.referenceListErrors.some((e) => /Uses "et al\." in the bibliography/i.test(e.message)),
    'Should flag "et al." used in Chalmers bibliography entry',
  );
  // Missing comma in (Hwang et al. 2024) should be flagged
  assert.ok(
    l2.inTextErrors.some((e) => /Missing comma before publication year "2024"/i.test(e.message)),
    'Should flag missing comma in (Hwang et al. 2024)',
  );

  // Hybrid AI Involvement & Extent Assessment on this paper should flag Moderate/Hybrid (Tier 3) due to duplicate DOI
  const wc = runWritingConsistencyAnalysis(l1, l2);
  const stylo = runStylometryAnalysis(l1, l2, {}, wc);
  assert.equal(stylo.aiExtentAssessment.tier, 3);
  assert.equal(stylo.aiExtentAssessment.sectionHeatmap.length, 6);
  assert.equal(stylo.aiExtentAssessment.extentByRole.length, 4);
  assert.ok(stylo.aiExtentAssessment.counterSignals.length > 0);
});

test('AI Involvement & Extent Assessment separates Tier 1 (natural student) from Tier 4 (heavy AI reliance)', () => {
  const [maya, marcus] = createSamplePapers();

  const mL1 = runLayer1Analysis(maya, DEFAULT_CONFIG);
  const mL2 = runLayer2Analysis(mL1);
  const mWc = runWritingConsistencyAnalysis(mL1, mL2);
  const mStylo = runStylometryAnalysis(mL1, mL2, {}, mWc);
  assert.equal(mStylo.aiExtentAssessment.tier, 1);
  assert.match(mStylo.aiExtentAssessment.label, /Minimal/i);

  const vL1 = runLayer1Analysis(marcus, DEFAULT_CONFIG);
  const vL2 = runLayer2Analysis(vL1);
  const vWc = runWritingConsistencyAnalysis(vL1, vL2);
  const vStylo = runStylometryAnalysis(vL1, vL2, {}, vWc);
  assert.equal(vStylo.aiExtentAssessment.tier, 4);
  assert.match(vStylo.aiExtentAssessment.label, /Extensive/i);
});

test('Master Rubric sections include Good (strengths) and Bad (why points are missing) in baseline, Gemini, and top of Markdown report', () => {
  const [maya, marcus] = createSamplePapers();

  // Clean paper: every section has concrete strengths, and any missing point must have a matching reason
  const mL1 = runLayer1Analysis(maya, DEFAULT_CONFIG);
  const mL2 = runLayer2Analysis(mL1);
  const mWc = runWritingConsistencyAnalysis(mL1, mL2);
  const mStylo = runStylometryAnalysis(mL1, mL2, {}, mWc);
  const mBase = computeDeterministicBaseline(maya, mL1, mL2, {}, mStylo, DEFAULT_CONFIG, mWc);
  for (const sec of mBase.rubricScores) {
    assert.ok(sec.strengths.length > 0, `Expected non-empty Good strengths for ${sec.sectionId}`);
    if (sec.missingPoints > 0) {
      assert.ok(sec.deductionReasons.length > 0, `Expected deductionReasons for ${sec.sectionId}`);
    } else {
      assert.equal(sec.deductionReasons.length, 0);
    }
  }

  // Flawed paper: every section missing points MUST explain why via deductionReasons
  const vL1 = runLayer1Analysis(marcus, DEFAULT_CONFIG);
  const vL2 = runLayer2Analysis(vL1);
  const vWc = runWritingConsistencyAnalysis(vL1, vL2);
  const vStylo = runStylometryAnalysis(vL1, vL2, {}, vWc);
  const vBase = computeDeterministicBaseline(marcus, vL1, vL2, {}, vStylo, DEFAULT_CONFIG, vWc);

  const missingSections = vBase.rubricScores.filter((s) => s.missingPoints > 0);
  assert.ok(missingSections.length >= 2, 'Marcus Vance should lose points in at least Body and Bibliography');
  for (const sec of missingSections) {
    assert.ok(
      sec.deductionReasons.length > 0,
      `Section "${sec.sectionTitle}" is missing ${sec.missingPoints} pts and must list deductionReasons`,
    );
  }
  const sumEarned = vBase.rubricScores.reduce((acc, s) => acc + s.earnedPoints, 0);
  assert.equal(sumEarned, vBase.totalScore);

  // Gemini response with explicit strengths & missing_points_reasons parses cleanly
  const gemNorm = normalizeGeminiResponse(
    {
      rubric_scores: {
        sections: [
          {
            section_id: 'abstract',
            earned_points: 17.5,
            strengths: ['Concise single-paragraph structure with clear focus.'],
            missing_points_reasons: ['Uncertainty & Significance: Missing explicit clinical significance (-2.5 pts)'],
            rationale: 'Mostly strong abstract.',
          },
          { section_id: 'introduction', earned_points: 20, strengths: ['Clear 3-paragraph funnel.'], missing_points_reasons: [] },
          { section_id: 'body', earned_points: 35, strengths: ['Good study summaries.'], missing_points_reasons: ['Synthesis: Needs stronger comparison between studies (-5 pts)'] },
          { section_id: 'discussion', earned_points: 20, strengths: ['Concrete limitations.'], missing_points_reasons: [] },
          { section_id: 'faith_science', earned_points: 20, strengths: ['Thoughtful 5-step Scripture integration.'], missing_points_reasons: [] },
          { section_id: 'bibliography', earned_points: 18, strengths: ['All sources verified.'], missing_points_reasons: ['Pechenik format: 2 journal names unabbreviated (-2 pts)'] },
        ],
      },
    },
    mBase,
  );
  const gemAbs = gemNorm.rubricScores.find((s) => s.sectionId === 'abstract');
  assert.equal(gemAbs.missingPoints, 2.5);
  assert.equal(gemAbs.strengths[0], 'Concise single-paragraph structure with clear focus.');
  assert.equal(gemAbs.deductionReasons[0].points, 2.5);
  assert.equal(gemAbs.deductionReasons[0].category, 'Uncertainty & Significance');

  // Markdown report renders Master Rubric Section Breakdown BEFORE Section A
  const md = generateStudentMarkdownReport(
    { ...marcus, layer1: vL1, layer2: vL2, verifications: {}, stylometry: vStylo, writingConsistency: vWc, grading: vBase, pointOverrides: {} },
    DEFAULT_CONFIG,
  );
  const rubricIdx = md.indexOf('## Master Rubric Section Breakdown');
  const secAIdx = md.indexOf('## A. Overall Assignment Compliance');
  assert.ok(rubricIdx > -1 && secAIdx > -1 && rubricIdx < secAIdx, 'Master Rubric breakdown must appear before Section A in Markdown export');
});

test('Acronym defined in plural form, e.g. "(SCFAs)", counts as defined when later used in singular ("SCFA")', () => {
  const mockPaper = {
    fileName: 'plural.docx',
    fileType: 'docx',
    studentName: 'Test Student',
    metadata: { fileType: 'docx' },
    rawText: [
      'Abstract',
      'Commensal bacteria ferment dietary fiber into short-chain fatty acids (SCFAs) that shape microglial maturation and inflammatory signaling in the brain.',
      'Introduction',
      'SCFA signaling reaches the brain through the circulation, and SCFA receptors are expressed on several immune cell types that interact with microglia during development.',
      'Theme 1',
      'Butyrate is the most studied of the SCFAs, and SCFA supplementation restores homeostatic microglia in germ-free mice. BDNF levels also rise, and BDNF is linked to synaptic plasticity.',
      'Conclusion',
      'Together these studies suggest that SCFA availability is a key environmental input to microglial state across development and disease.',
      'Bibliography',
      'Smith, J. 2022. Sample study. Science 375: 100-105. https://doi.org/10.1126/science.0000001',
    ].join('\n\n'),
  };

  const l1 = runLayer1Analysis(mockPaper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const wc = runWritingConsistencyAnalysis(l1, l2);

  assert.ok(
    !wc.acronymErrors.some((e) => /^SCFAs?$/.test(e.original)),
    `SCFA must not be flagged as undefined or used before definition: ${JSON.stringify(wc.acronymErrors)}`,
  );
  assert.ok(
    !wc.acronymErrors.some((e) => /never used/.test(e.explanation) && /SCFA/.test(e.original)),
    'Singular SCFA uses must count as uses of the defined SCFAs acronym',
  );
  assert.ok(
    wc.definedAcronyms.some((d) => d.acronym === 'SCFAs' && d.term === 'short-chain fatty acids'),
    'Defined acronym list keeps the form the student wrote',
  );
  // A genuinely undefined acronym is still caught
  assert.ok(
    wc.acronymErrors.some((e) => e.original === 'BDNF' && /without being defined/.test(e.explanation)),
    'Undefined BDNF must still be flagged',
  );

  // Sample paper 1 defines "(SCFAs)" in the Abstract and later writes "SCFA" -> no undefined-acronym deduction
  const [maya] = createSamplePapers();
  const mayaL1 = runLayer1Analysis(maya, DEFAULT_CONFIG);
  const mayaWc = runWritingConsistencyAnalysis(mayaL1, runLayer2Analysis(mayaL1));
  assert.ok(
    !mayaWc.acronymErrors.some((e) => e.original === 'SCFA' && /without being defined/.test(e.explanation)),
    'Maya Lin must not be penalized for an undefined SCFA',
  );
});

test('CSV gradebook includes a Grade Source column (automated baseline vs Gemini, plus instructor overrides)', () => {
  const [maya, marcus] = createSamplePapers();
  const buildFull = (raw) => {
    const layer1 = runLayer1Analysis(raw, DEFAULT_CONFIG);
    const layer2 = runLayer2Analysis(layer1);
    const stylometry = runStylometryAnalysis(layer1, layer2, {});
    const grading = computeDeterministicBaseline(raw, layer1, layer2, {}, stylometry, DEFAULT_CONFIG);
    return { ...raw, layer1, layer2, verifications: {}, stylometry, grading, pointOverrides: {} };
  };

  const baselineOnly = buildFull(marcus);
  const overridden = buildFull(maya);
  overridden.pointOverrides = { abstract: 15 };
  const gemini = buildFull(maya);
  gemini.studentName = 'Gemini Student';
  gemini.grading = { ...gemini.grading, source: 'gemini_full_grade' };

  const csv = generateBatchCsv([baselineOnly, overridden, gemini], DEFAULT_CONFIG);
  const lines = csv.trim().split('\r\n');
  const headers = lines[0].split(',');
  const col = headers.indexOf('Grade Source');
  assert.ok(col > -1, 'CSV header must include Grade Source');
  assert.equal(headers[col - 1], 'Letter Grade');
  assert.equal(headers[col + 1], 'Canvas Feedback');

  const sourceCell = (i) => lines[i].split(',')[col];
  assert.equal(sourceCell(1), 'Automated baseline (content not reviewed)');
  assert.equal(sourceCell(2), 'Automated baseline (content not reviewed) + instructor overrides');
  assert.equal(sourceCell(3), 'Gemini full grade');

  // An override equal to the earned score is not a real change
  const earnedAbstract = baselineOnly.grading.rubricScores.find((s) => s.sectionId === 'abstract').earnedPoints;
  const eff = computeEffectiveScores(baselineOnly.grading, { abstract: earnedAbstract });
  assert.equal(describeGradeSource(baselineOnly.grading, eff.sections), 'Automated baseline (content not reviewed)');
});
