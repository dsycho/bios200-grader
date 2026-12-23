// Turnitin highlight matches, OCR repairs, and the rubric's sub-criterion scoring.
// All names, titles, DOIs and prose here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_CONFIG } from '../src/data/rubric.js';
import { isTitleCaseHeading, repairOcrCitationNames } from '../src/utils/documentParser.js';
import {
  cleanPageImage,
  fixOcrText,
  turnitinOverlay,
  markTurnitinWords,
  collectTurnitinMatches,
  upscaleRgba,
} from '../src/utils/pageOcr.js';
import { runLayer1Analysis } from '../src/utils/complianceAndForensics.js';
import { runLayer2Analysis, cleanReferenceText, repairOcrDoiText } from '../src/utils/pechenikLinter.js';
import { runWritingConsistencyAnalysis } from '../src/utils/writingConsistency.js';
import { runStylometryAnalysis } from '../src/utils/stylometry.js';
import { computeDeterministicBaseline } from '../src/utils/geminiGrader.js';
import { buildSubCriteria, criterionForReason } from '../src/utils/subCriteria.js';
import { findCoauthorDiscrepancy, classifyVerificationResult } from '../src/utils/sourceVerifier.js';
import { generateStudentMarkdownReport, computeEffectiveScores } from '../src/utils/exporters.js';

function gradePaper(paragraphs, metadata = {}, verifications = {}) {
  const paragraphMeta = paragraphs
    .map((p) => (typeof p === 'string' ? { text: p } : p))
    .map((p) => ({ highlightColor: null, italicSpans: null, hasHangingIndent: null, ...p }));
  const paper = {
    fileName: 'p.docx',
    fileType: 'docx',
    studentName: 'Sam Park',
    rawText: paragraphMeta.map((p) => p.text).join('\n\n'),
    paragraphMeta,
    metadata: { fileType: 'docx', ...metadata },
  };
  const l1 = runLayer1Analysis(paper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const wc = runWritingConsistencyAnalysis(l1, l2);
  const baseline = computeDeterministicBaseline(paper, l1, l2, verifications, runStylometryAnalysis(l1, l2, verifications), DEFAULT_CONFIG, wc);
  return { paper, l1, l2, wc, baseline };
}

const REFS = [
  'Adams, R., Baker, T., and Ng, L. 2023. Soil fungi under drought. J. Plant Ecol. 16: 1-9. https://doi.org/10.1000/test.0001',
  'Baker, T., and Ng, L. 2024. Fungal networks in dry soils. Soil Biol. 12: 20-31. https://doi.org/10.1000/test.0002',
];
const COPIED =
  'the most widely studied network of fungal threads in temperate forests carries water between neighboring trees during the long dry summer months of each year';

function paperWith(intro, body = 'Network size grew with rainfall in three field sites (Baker and Ng, 2024).') {
  return [
    { text: 'Abstract', isHeading: true },
    { text: 'This review summarizes recent field studies of soil fungi and drought in forests. '.repeat(3).trim() },
    { text: 'Introduction', isHeading: true },
    { text: intro },
    { text: 'Theme 1: Fungal Networks Move Water', isHeading: true },
    { text: body },
    { text: 'Bibliography', isHeading: true },
    ...REFS.map((text) => ({ text })),
  ];
}

test('Turnitin overlay: highlight rectangles and numbered badges are read from the page drawing', async () => {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const rect = (x0, y0, x1, y1) => [OPS.constructPath, [[], [], [x0, y0, x1, y1]]];
  const ops = [
    [OPS.save, null],
    [OPS.setFillRGBColor, [232, 12, 215]],
    rect(98, 700, 110, 712), // badge "7", sitting on the highlight's start
    [OPS.fill, null],
    rect(100, 688, 400, 700), // first highlighted line
    [OPS.fill, null],
    rect(72, 674, 250, 686), // its second line
    [OPS.fill, null],
    [OPS.setFillRGBColor, [20, 20, 20]],
    rect(72, 600, 400, 612), // a dark rule: not a highlight
    [OPS.fill, null],
    [OPS.restore, null],
  ];
  const opList = { fnArray: ops.map((o) => o[0]), argsArray: ops.map((o) => o[1]) };
  const overlay = turnitinOverlay(opList, OPS, [{ str: '7', transform: [1, 0, 0, 1, 101, 703], width: 5, height: 7 }]);
  assert.deepEqual(overlay.badges.map((b) => [b.number, b.color]), [[7, 'e80cd7']]);
  assert.equal(overlay.highlights.length, 2);

  const words = [
    { text: 'Our', x0: 72, y0: 690, x1: 92, y1: 698 },
    { text: 'fungal', x0: 104, y0: 690, x1: 140, y1: 698 },
    { text: 'threads', x0: 144, y0: 690, x1: 180, y1: 698 },
    { text: 'carry', x0: 74, y0: 676, x1: 100, y1: 684 },
    { text: 'water.', x0: 104, y0: 676, x1: 140, y1: 684 },
    { text: 'Later', x0: 300, y0: 676, x1: 330, y1: 684 },
  ];
  const marked = markTurnitinWords(words, overlay);
  assert.deepEqual(marked.map((w) => w.match), [null, 7, 7, 7, 7, null]);
  const matches = collectTurnitinMatches(marked);
  assert.deepEqual(matches, [
    { number: 7, matchedWords: 4, pieces: [{ text: 'fungal threads carry water.', matchedWords: 4, spanWords: 4, hits: '1111' }] },
  ]);
});

test('Turnitin matches: one changed word stays inside a match; a long gap ends it', () => {
  const w = (text, match) => ({ text, match });
  const marked = [w('a', 3), w('b', 3), w('changed', null), w('c', 3), w('x', null), w('y', null), w('z', null), w('d', 3)];
  const [m] = collectTurnitinMatches(marked);
  assert.equal(m.pieces.length, 2);
  assert.deepEqual(m.pieces[0], { text: 'a b changed c', matchedWords: 3, spanWords: 4, hits: '1101' });
  assert.equal(m.matchedWords, 4);
});

test('Grading Turnitin matches (locked standard): 15+ copied words zero the Voice row; 10–14 words cost -0.5', () => {
  const intro = `Fungal threads matter because ${COPIED} (Adams et al., 2023). Our review asks how drought changes these networks.`;
  const body =
    'Network size grew with rainfall in three field sites, and the trees linked by the largest networks kept more of their leaves through the summer (Baker and Ng, 2024).';
  const { baseline } = gradePaper(paperWith(intro, body), {
    turnitinMatches: [
      { number: 4, matchedWords: 26, pieces: [{ text: COPIED, matchedWords: 26, spanWords: 26, hits: '1'.repeat(26) }] },
      {
        number: 9,
        matchedWords: 12,
        pieces: [{ text: 'the trees linked by the largest networks kept more of their leaves through', matchedWords: 13, spanWords: 13, hits: '1'.repeat(13) }],
      },
    ],
  });
  const sec = (id) => baseline.rubricScores.find((s) => s.sectionId === id);
  const introVoice = sec('introduction').subCriteria.find((c) => c.id === 'intro_voice');
  assert.equal(introVoice.earnedPoints, 0, 'Scientific Voice & Originality 0/2');
  assert.match(introVoice.reasons[0].explanation, /verbatim copying \(Turnitin match #4/);
  assert.match(introVoice.reasons[0].explanation, /Paraphrase completely in your own words and sentence structure/);
  assert.doesNotMatch(introVoice.reasons[0].explanation, /\b1[0-5] words|10–14/, 'thresholds stay internal');
  assert.ok(!sec('introduction').strengths.some((g) => /Own words/.test(g)), 'No "own words" praise next to copying');
  const bodyVoice = sec('body').subCriteria.find((c) => c.id === 'body_voice');
  assert.equal(bodyVoice.deducted, 0.5, 'The 13-word match is insufficient paraphrasing (-0.5)');
  assert.match(bodyVoice.reasons[0].explanation, /insufficient paraphrasing \(Turnitin match #9/);
  assert.ok(baseline.academicIntegrityFindings.some((f) => /Insufficient Paraphrasing/.test(f.type)));
});

test('Sub-criteria: each deduction lands under its rubric row, and a row never loses more than its points', () => {
  assert.equal(criterionForReason('abstract', { category: 'Acronyms' }), 'abs_mechanics');
  assert.equal(criterionForReason('introduction', { category: 'Citation punctuation & placement' }), 'intro_flow');
  assert.equal(criterionForReason('body', { category: 'Acronyms' }), 'body_voice');
  assert.equal(criterionForReason('body', { category: 'Citation year mismatch' }), 'body_citations');
  assert.equal(criterionForReason('discussion', { category: 'Writing consistency' }), 'disc_flow');
  assert.equal(criterionForReason('bibliography', { category: 'Source minimum' }), 'bib_sources');
  assert.equal(criterionForReason('bibliography', { category: 'Pechenik formatting' }), 'bib_pechenik');
  assert.equal(criterionForReason('bibliography', { category: 'Bibliography mechanics (6c)' }), 'bib_mechanics');

  const rows = buildSubCriteria('bibliography', [
    { category: 'Unused / missing / duplicate refs', points: 6, explanation: 'x' },
    { category: 'Source minimum', points: 4, explanation: 'y' },
    { category: 'Pechenik formatting', points: 1, explanation: 'z' },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.earnedPoints, r.capped]), [
    ['bib_sources', 0, true],
    ['bib_pechenik', 5, false],
    ['bib_mechanics', 6, false],
  ]);
});

test('Bibliography 6a: source-count deductions together stop at 8 points', () => {
  const body = 'Drought shrank fungal networks in one site (Adams et al., 2023).';
  const refs = [
    ...REFS,
    'Cole, P., and Diaz, M. 2015. An older listed study. Ecol. Lett. 8: 1-5. https://doi.org/10.1000/test.0003',
    'Diaz, M. 2016. Another listed study nobody cites. Ecol. Lett. 9: 6-9. https://doi.org/10.1000/test.0004',
  ];
  const paras = paperWith('Fungi move water between trees (Baker and Ng, 2024).', body).slice(0, -2).concat(refs.map((text) => ({ text })));
  const { baseline } = gradePaper(paras);
  const bib = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  const sources = bib.subCriteria.find((c) => c.id === 'bib_sources');
  assert.equal(sources.deducted, 8, 'unused entries and the source minimum ask for more than 8');
  const others = bib.subCriteria.filter((c) => c.id !== 'bib_sources').reduce((sum, c) => sum + c.deducted, 0);
  assert.equal(bib.earnedPoints, 20 - 8 - others, 'only 6a is capped; 6b and 6c are scored on their own');
});

test('Bibliography: coauthors written initials-first are flagged once per entry', () => {
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024).');
  paras[paras.length - 2] = {
    text: 'Adams, R., T. Baker, L. Ng, and P. Cole. 2023. Soil fungi under drought. J. Plant Ecol. 16: 1-9. https://doi.org/10.1000/test.0001',
  };
  const { baseline } = gradePaper(paras);
  const errs = baseline.errorsByCategory.pechenik_bibliography.map((e) => e.explanation);
  assert.equal(errs.filter((e) => /initials-first/.test(e)).length, 1, errs.join(' | '));
});

test('Acronyms: a symbol used before its long form, and a long form never followed by the symbol', () => {
  const intro =
    'Inflammation rises after birth, and TNF-α is one marker. Tumor necrosis factor-alpha also rises with stress (Adams et al., 2023). Our review asks how exercise changes this.';
  const body =
    'PSS scores fell after the program (Baker and Ng, 2024). PSS cutoffs differed by site. Lower PSS scores lasted six months. The Perceived Stress Scale was used in every trial.';
  const { wc } = gradePaper(paperWith(intro, body));
  const msgs = wc.acronymErrors.map((e) => e.explanation);
  assert.ok(msgs.some((m) => /"tumor necrosis factor-alpha" without "\(TNF-α\)"/.test(m) || /TNF/.test(m)), msgs.join(' | '));
  assert.ok(msgs.some((m) => /"PSS" is used 3 times before "Perceived Stress Scale" is spelled out/.test(m)), msgs.join(' | '));
});

test('Writing consistency: two paragraphs pasted together under another heading are one -1.5 deduction', () => {
  const p1 =
    'Exercise programs during pregnancy lowered later symptom scores in most trials, and the benefit held when sessions were supervised and lasted at least twelve weeks across sites (Adams et al., 2023).';
  const p2 =
    'Fungal network studies remain small, use different outcome scales, and rarely follow participants for more than one season, which limits how far these findings can be generalized (Baker and Ng, 2024).';
  const paras = [
    ...paperWith('Fungi move water between trees (Adams et al., 2023). Our review asks how drought changes this.', p1).slice(0, 6),
    { text: p2 },
    { text: 'Discussion', isHeading: true },
    { text: p1 },
    { text: p2 },
    { text: 'Bibliography', isHeading: true },
    ...REFS.map((text) => ({ text })),
  ];
  const { wc, baseline } = gradePaper(paras);
  const dup = wc.consistencyErrors.filter((e) => /duplicated paragraph/i.test(e.explanation));
  assert.equal(dup.length, 1);
  assert.equal(dup[0].deduction, 1.5);
  const disc = baseline.rubricScores.find((s) => s.sectionId === 'discussion');
  assert.equal(disc.subCriteria.find((c) => c.id === 'disc_flow').earnedPoints, 1.5);
});

test('Report export: the section table lists each sub-criterion with its points', () => {
  const intro = `Fungal threads matter because ${COPIED} (Adams et al., 2023). Our review asks: how does drought change these networks?`;
  const { paper, l1, l2, wc, baseline } = gradePaper(paperWith(intro), {
    turnitinMatches: [{ number: 4, matchedWords: 26, pieces: [{ text: COPIED, matchedWords: 26, spanWords: 26, hits: '1'.repeat(26) }] }],
  });
  const md = generateStudentMarkdownReport(
    { studentName: 'Sam Park', paperTitle: 'Soil Fungi', fileName: paper.fileName, layer1: l1, layer2: l2, grading: baseline, writingConsistency: wc, verifications: {} },
    DEFAULT_CONFIG,
  );
  assert.match(md, /\*\*Scientific Voice & Originality \(`0\.0\/2`, `-2\.0`\):\*\* originality \/ copying — verbatim copying \(Turnitin match #4/);
  assert.match(md, /All other Introduction criteria met \(`5\/5`, `5\/5`, `5\/5`, `3\/3`\)\./);
  assert.match(md, /\| \*\*TOTAL\*\* \| \*\*140\*\* \|/);
  assert.match(md, /\*\*Missing required section \(`-20\.0`\):\*\* Required "4\. Discussion \/ Conclusion" section was not detected in the manuscript — Paragraph 1 `0\.0\/5`/);
  const canvas = baseline.rubricScores.find((s) => s.sectionId === 'introduction').canvasFeedback;
  assert.match(canvas, /Point Deductions:\nScientific Voice & Originality \(0\.0\/2, -2\.0\):\n- Originality \/ copying \(-2 pts\)/);
});

test('OCR repairs: lost periods, doubled commas, and misread link hosts', () => {
  assert.equal(fixOcrText('(Adams etal, 2023)'), '(Adams et al., 2023)');
  assert.equal(fixOcrText('as shown (Adams et al,'), 'as shown (Adams et al.,');
  assert.equal(fixOcrText('Ng, L,, and Cole, P.'), 'Ng, L., and Cole, P.');
  assert.equal(fixOcrText('https://dot.org/10.1000/test.0002'), 'https://doi.org/10.1000/test.0002');
  assert.equal(fixOcrText('https://doi.org/10.1000/].soil.2021'), 'https://doi.org/10.1000/j.soil.2021');
});

test('OCR: an underline under a link is erased so the words above it can be read', () => {
  const W = 400;
  const H = 120;
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  const paint = (x0, y0, x1, y1) => {
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) data.set([20, 20, 200, 255], (y * W + x) * 4);
  };
  for (let x = 30; x < 370; x += 10) paint(x, 40, x + 3, 70); // letters
  paint(30, 74, 370, 76); // a 2-pixel underline
  const { ink } = cleanPageImage(data, W, H, { dpi: 200 });
  assert.equal(ink[75 * W + 200], 0, 'the underline is gone');
  assert.equal(ink[55 * W + 31], 1, 'the letters stay');
});

test('Headings and misread surnames in OCR text', () => {
  assert.equal(isTitleCaseHeading('Exercise Lowers Symptom Scores in New Mothers'), true);
  assert.equal(isTitleCaseHeading('Exercise lowers symptom scores in new mothers.'), false);
  assert.equal(isTitleCaseHeading('Adams et al. (2023) Found Lower Scores'), false);

  const paras = [
    { text: 'Water moved between trees (Rnoore et al., 2023) in every plot.' },
    { text: 'Bibliography', isHeading: true },
    { text: 'Moore, R., and Ng, L. 2023. Soil fungi. J. Plant Ecol. 16: 1-9. https://doi.org/10.1000/test.0001' },
  ];
  assert.equal(repairOcrCitationNames(paras), 1);
  assert.equal(paras[0].text, 'Water moved between trees (Moore et al., 2023) in every plot.');
});

test('OCR: page pictures are enlarged in JavaScript, the same way in every browser', () => {
  // A 4×2 picture: black left half, white right half
  const w = 4;
  const h = 2;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) src.set(x < 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * w + x) * 4);
  const out = upscaleRgba(src, w, h, 8, 4);
  assert.equal(out.length, 8 * 4 * 4);
  const px = (x, y) => Array.from(out.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4));
  assert.deepEqual(px(0, 0), [0, 0, 0, 255], 'solid black stays black');
  assert.deepEqual(px(7, 3), [255, 255, 255, 255], 'solid white stays white');
  assert.ok(px(3, 1)[0] > 0 && px(4, 1)[0] < 255, 'the edge is smoothed');
  assert.deepEqual(upscaleRgba(src, w, h, 8, 4), out, 'the same pixels every time');
});

test('Instructor deductions: added under a rubric row, they count toward the score, the report and the Canvas comment', () => {
  const intro = `Fungal threads matter because ${COPIED} (Adams et al., 2023). Our review asks how drought changes these networks.`;
  const { paper, l1, l2, wc, baseline } = gradePaper(paperWith(intro), {
    turnitinMatches: [{ number: 4, matchedWords: 26, pieces: [{ text: COPIED, matchedWords: 26, spanWords: 26, hits: '1'.repeat(26) }] }],
  });
  const rowDeductions = [
    { id: 'a', sectionId: 'introduction', criterionId: 'intro_p1', points: 1, note: 'The drought statistic comes from another study, not Adams et al. (2023).' },
    { id: 'b', sectionId: 'introduction', criterionId: 'intro_voice', points: 1, note: 'Another copied sentence.' },
  ];
  const before = computeEffectiveScores(baseline, {}, []);
  const after = computeEffectiveScores(baseline, {}, rowDeductions);
  const intro0 = before.sections.find((s) => s.sectionId === 'introduction');
  const intro1 = after.sections.find((s) => s.sectionId === 'introduction');
  assert.equal(intro1.effectivePoints, intro0.effectivePoints - 1, 'Voice & Originality was already 0/2, so only Paragraph 1 costs more');
  assert.equal(after.totalScore, before.totalScore - 1);
  assert.equal(intro1.subCriteria.find((c) => c.id === 'intro_p1').earnedPoints, 4);
  assert.match(intro1.canvasFeedback, /Paragraph 1 \(4\.0\/5, -1\.0\):\n- Instructor review \(-1 pt\): The drought statistic comes from another study/);

  const md = generateStudentMarkdownReport(
    { studentName: 'Sam Park', paperTitle: 'Soil Fungi', fileName: paper.fileName, layer1: l1, layer2: l2, grading: baseline, writingConsistency: wc, verifications: {}, rowDeductions },
    DEFAULT_CONFIG,
  );
  assert.match(md, /\*\*Paragraph 1 \(`4\.0\/5`, `-1\.0`\):\*\* The drought statistic comes from another study, not Adams et al\. \(2023\) \(`-1\.0`\)\./);
});

test('After Verify All: coauthors who are not authors of the DOI’s article cost 6b -0.5', () => {
  const ref = { allAuthorSurnames: ['Adams', 'Hall', 'Moss'] };
  const record = { authors: [{ family: 'Adams' }, { family: 'Usui' }, { family: 'Ito' }] };
  assert.match(findCoauthorDiscrepancy(ref, record), /Hall, Moss are not authors of it; it lists Usui, Ito/);
  const longer = { authors: [{ family: 'Adams' }, { family: 'Okamura' }, { family: 'Ito' }] };
  assert.equal(findCoauthorDiscrepancy({ allAuthorSurnames: ['Adams', 'Okamurra', 'Ito'] }, longer), null, 'a one-letter slip in a long name is not a wrong person');

  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024).');
  const verifications = {
    'ref-1': { status: 'Verified', coauthorDiscrepancy: findCoauthorDiscrepancy({ allAuthorSurnames: ['Adams', 'Baker', 'Ng'] }, { authors: [{ family: 'Adams' }, { family: 'Usui' }, { family: 'Ito' }] }) },
  };
  const { baseline } = gradePaper(paras, {}, verifications);
  const errs = baseline.errorsByCategory.pechenik_bibliography.filter((e) => /Coauthor names don't match/.test(e.explanation));
  assert.equal(errs.length, 1);
  const bib = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  assert.match(bib.subCriteria.find((c) => c.id === 'bib_pechenik').reasons[0].explanation, /wrong coauthors/);
});

test('After Verify All: a result worded like one source’s abstract but cited to another is a -1 under Paragraphs B', () => {
  const finding =
    'plants in the watered plots kept a higher share of green leaves and a lower rate of branch loss through the dry season';
  const body = `A long field study tracked drought responses. Trees in the watered plots fared better: ${finding} (Adams et al., 2023). Later work agreed.`;
  const verifications = {
    'ref-2': {
      status: 'Verified',
      abstract: `We ran a three-year irrigation trial in two forests. ${finding[0].toUpperCase()}${finding.slice(1)}, compared with unwatered controls, and fungal networks grew larger.`,
    },
  };
  const { baseline } = gradePaper(paperWith('Fungi move water between trees (Baker and Ng, 2024). Our review asks how.', body), {}, verifications);
  const evidence = baseline.rubricScores.find((s) => s.sectionId === 'body').subCriteria.find((c) => c.id === 'body_evidence');
  assert.equal(evidence.earnedPoints, 13, 'Paragraphs B 13/14');
  assert.match(evidence.reasons[0].explanation, /credited to Adams et al\. \(2023\), but its wording comes from the abstract of Baker \(2024\)/);
});

test('After Verify All: a duplicate-DOI entry whose authors don’t match the DOI is charged once, and the real entry counts', () => {
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024; Cole and Diaz, 2024).');
  paras.push({ text: 'Cole, P., and Diaz, M. 2024. Fungal networks in dry soils. Soil Biol. 12: 20-31. https://doi.org/10.1000/test.0002' });
  const refsOf = gradePaper(paras).l2.references;
  const id = (name) => refsOf.find((r) => r.firstAuthorLast === name).id;
  const verifications = {
    [id('Adams')]: { status: 'Verified', inferredArticleKind: 'primary' },
    [id('Baker')]: { status: 'Verified', inferredArticleKind: 'primary' },
    [id('Cole')]: { status: 'Metadata Mismatch / Partially Fabricated', discrepancies: ['Author mismatch.'], inferredArticleKind: 'primary' },
  };
  const { baseline } = gradePaper(paras, {}, verifications);
  const sources = baseline.rubricScores.find((s) => s.sectionId === 'bibliography').subCriteria.find((c) => c.id === 'bib_sources');
  const categories = sources.reasons.map((r) => r.category);
  assert.ok(categories.includes('Unused / missing / duplicate refs'));
  assert.ok(!categories.includes('Source authenticity & recency'), 'not charged a second time as mismatched');
  assert.equal(baseline.sourceCounts.eligiblePeerReviewed, 2, 'Adams and Baker count; the copy does not');
});

test('Times-cited tags, OCR-damaged DOIs, and volume-only publishers are read as the student wrote them', () => {
  assert.equal(cleanReferenceText('Soil Biol. 12: 20-31. https://doi.org/10.1000/test.0002 (3x)'), 'Soil Biol. 12: 20-31. https://doi.org/10.1000/test.0002');
  assert.equal(cleanReferenceText('x. https://doi.org/10.1016/;.soil.2023.01.004 (1×)'), 'x. https://doi.org/10.1016/j.soil.2023.01.004');
  assert.equal(cleanReferenceText('x. https://doi.org/10.1111/fung. 40417 (1x)'), 'x. https://doi.org/10.1111/fung.40417');

  const refs = [
    'Adams, R., Baker, T., and Ng, L. 2023. Soil fungi under drought. Plant ecology and evolution. 208: 14-27. https://doi.org/10.1016/;.pee.2023.04.011 (1x)',
    'Baker, T., and Ng, L. 2024. Fungal networks in dry soils. Soil biology and biochemistry. 21(4). 310-322. https://doi.org/10.1000/test.0002 (2x)',
    'Cole, P., and Diaz, M. 2024. Roots in drought. Forest science and ecology. 30(2): 77-90. https://doi.org/10.1000/test. 0003 (1x)',
  ];
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024; Cole and Diaz, 2024).');
  paras.splice(paras.length - REFS.length, REFS.length, ...refs.map((text) => ({ text })));
  const { l2 } = gradePaper(paras);
  const [a, b, c] = l2.references;
  assert.deepEqual([a.volume, a.pages, a.doi], ['208', '14-27', '10.1016/j.pee.2023.04.011']);
  assert.deepEqual([b.volume, b.issue, b.pages], ['21', '4', '310-322'], 'a colon read as a period is still volume(issue): pages');
  assert.equal(c.doi, '10.1000/test.0003');
  const all = l2.references.flatMap((r) => r.errors).join(' | ');
  assert.doesNotMatch(all, /Missing volume|Missing issue|unabbreviated/, all);
});

test('A malformed "et al." in running text is caught ("Walker et. al tested…")', () => {
  const { baseline } = gradePaper(
    paperWith('Fungi move water between trees (Baker and Ng, 2024). Our review asks how.', 'Adams et. al measured water flow in fungal networks (Adams et al., 2023).'),
  );
  const cm = baseline.rubricScores.find((s) => s.sectionId === 'body').subCriteria.find((c) => c.id === 'body_citations');
  assert.equal(cm.earnedPoints, 3.5);
  assert.match(cm.reasons[0].explanation, /Adams et\. al → Adams et al\./);
});

test('When CrossRef cannot be reached, sources are not counted as ineligible', () => {
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024).');
  const failed = { status: 'Unverifiable (Manual Check Needed)', lookupFailed: true, summary: 'Could not complete live lookup (network).' };
  const without = gradePaper(paras).baseline;
  const offline = gradePaper(paras, {}, { 'ref-1': failed, 'ref-2': failed }).baseline;
  assert.equal(offline.sourceCounts.eligiblePeerReviewed, without.sourceCounts.eligiblePeerReviewed);
  assert.equal(offline.totalScore, without.totalScore);
});

test('Links: authors need no "and"; any link is accepted; a missing link or a DOI that opens nothing is charged', () => {
  const refs = [
    'Adams, R., Baker, T., Ng, L. 2023. Soil fungi under drought. J. Plant Ecol. 16(2): 1-9. https://doi.org/10.1000/test.0001',
    'Baker, T., Ng, L. 2024. Fungal networks in dry soils. Soil Biol. 12(1): 20-31. https://example.edu/papers/fungal-networks.pdf',
    'Cole, P., Diaz, M. 2024. Roots in drought. Forest Sci. 30(2): 77-90.',
  ];
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024; Cole and Diaz, 2024).');
  paras.splice(paras.length - REFS.length, REFS.length, ...refs.map((text) => ({ text })));
  const { l2, baseline } = gradePaper(paras);
  const [a, b, c] = l2.references;
  assert.deepEqual(a.errors, [], 'comma-only author list with a DOI is correct');
  assert.deepEqual(b.errors, [], 'a web link instead of a DOI is accepted');
  assert.equal(b.otherLink, 'https://example.edu/papers/fungal-networks.pdf');
  assert.ok(c.errors.some((e) => /^Missing link/.test(e)));
  const bib = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  assert.ok(bib.coachingTips.some((t) => /Baker \(2024\) links to a web page instead of a DOI \(0 pts\): open https:\/\/example\.edu/.test(t)));

  // After Verify All: the DOI doesn't exist, but the article is found by its title
  const v = classifyVerificationResult(
    { id: 'ref-1', doi: '10.1000/test.9999', title: 'Soil fungi under drought', firstAuthorLast: 'Adams', allAuthorSurnames: ['Adams', 'Baker', 'Ng'], year: 2023 },
    {
      doiNotFound: true,
      searchRecord: { title: 'Soil fungi under drought', firstAuthorFamily: 'Adams', authors: [{ family: 'Adams' }, { family: 'Baker' }, { family: 'Ng' }], year: 2023, journal: 'J. Plant Ecol.', doi: '10.1000/test.0001', isPeerReviewed: true },
    },
    10,
    2026,
  );
  assert.equal(v.status, 'Verified');
  assert.match(v.brokenLinkDiscrepancy, /doesn't open the article: 10\.1000\/test\.9999 does not exist; the article's DOI is 10\.1000\/test\.0001/);
  const { baseline: after } = gradePaper(paras, {}, { 'ref-1': v });
  const pech = after.rubricScores.find((s) => s.sectionId === 'bibliography').subCriteria.find((x) => x.id === 'bib_pechenik');
  assert.match(pech.reasons.map((r) => r.explanation).join(' '), /link doesn't open the article/);
});

test('Page-picture DOI damage is repaired, and entries glued after a damaged DOI are split again', () => {
  assert.equal(repairOcrDoiText('Soil Biol. 4: 9. 10,1016/j,soil.2021.104455'), 'Soil Biol. 4: 9. 10.1016/j.soil.2021.104455');
  assert.equal(repairOcrDoiText('Fungi 3(2):7. 10.3390/fungi 30200071'), 'Fungi 3(2):7. 10.3390/fungi30200071');
  assert.equal(repairOcrDoiText('Env. Health 2:4. 10.1186/540404-021-0007-1'), 'Env. Health 2:4. 10.1186/s40404-021-0007-1');

  const lines = [
    'Adams, R., Baker, T., Ng, L. 2023. Soil fungi under',
    'drought. J. Plant Ecol. 16(2): 1-9. 10,1016/j,pee.2023.01.001',
    'Baker, T., Ng, L. 2024. Fungal networks in',
    'dry soils. Soil Biol. 12(1): 20-31. 10.3390/soil 12010020',
    'Cole, P., Diaz, M. 2024. Roots in drought. Forest Sci. 30(2): 77-90. https://doi.org/10.1000/test.0003',
  ];
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023; Baker and Ng, 2024; Cole and Diaz, 2024).');
  paras.splice(paras.length - REFS.length, REFS.length, ...lines.map((text) => ({ text })));
  const refs = gradePaper(paras).l2.references;
  assert.deepEqual(refs.map((r) => r.firstAuthorLast), ['Adams', 'Baker', 'Cole']);
  assert.deepEqual(refs.map((r) => r.doi), ['10.1016/j.pee.2023.01.001', '10.3390/soil12010020', '10.1000/test.0003']);
});

test('A citation with a one-letter name slip AND a one-year slip is one source with two errors, not missing + unused', () => {
  const paras = paperWith('Fungi move water between trees (Adams et al., 2023).', 'Network size grew with rainfall (Bakker and Ng 2023).');
  const { baseline } = gradePaper(paras);
  const bib = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  assert.ok(!bib.deductionReasons.some((r) => r.category === 'Unused / missing / duplicate refs'), JSON.stringify(bib.deductionReasons));
  const body = baseline.rubricScores.find((s) => s.sectionId === 'body');
  const cats = body.deductionReasons.map((r) => r.category);
  assert.ok(cats.includes('Misspelled author surname'));
  assert.ok(cats.includes('Citation year mismatch'));
});

test('Read from page pictures: names one vowel apart are a note (an accent misread), not a misspelling', () => {
  const lines = ['Benitez, I., Ruiz, E. 2023. Soil fungi under drought. J. Plant Ecol. 16(2): 1-9. https://doi.org/10.1000/test.0001', REFS[1]];
  const paras = paperWith('Fungi move water between trees (Banitez and Ruiz, 2023; Baker and Ng, 2024).');
  paras.splice(paras.length - REFS.length, REFS.length, ...lines.map((text) => ({ text })));
  const typed = gradePaper(paras).baseline;
  const pictured = gradePaper(paras, { textSource: 'ocr' }).baseline;
  const charged = (b) => b.rubricScores.flatMap((s) => s.deductionReasons).some((r) => r.category === 'Misspelled author surname');
  assert.equal(charged(typed), true, 'a typed paper is charged');
  assert.equal(charged(pictured), false, 'a page-picture paper gets a note');
});

test('Turnitin: -2 needs one unbroken copied run; short gaps ("at 3") bridge; changed words leave mirroring (-0.5) or nothing', () => {
  const copied =
    'plants in the watered plots kept a higher share of green leaves and lower branch loss at 3 months after the dry season ended in every plot';
  const words = copied.split(' ');
  const gapAt = (idxs) => words.map((_, i) => (idxs.includes(i) ? '0' : '1')).join('');
  const run = (hits) => {
    const intro = `Fungal threads matter because ${copied} (Adams et al., 2023). Our review asks how drought changes these networks.`;
    const { baseline } = gradePaper(paperWith(intro), {
      turnitinMatches: [{ number: 6, matchedWords: words.length, pieces: [{ text: copied, matchedWords: words.length, spanWords: words.length, hits }] }],
    });
    return baseline.rubricScores.find((s) => s.sectionId === 'introduction').subCriteria.find((c) => c.id === 'intro_voice').earnedPoints;
  };
  assert.equal(run(gapAt([words.indexOf('at'), words.indexOf('3')])), 0, '"at 3" unhighlighted still counts as one copied run (-2)');
  // Changed words split it into runs under 10, but 26 of 29 words still match the source: structural mirroring
  assert.equal(run(gapAt([words.indexOf('kept'), words.indexOf('share'), words.indexOf('branch')])), 1.5, 'mirrors the source: -0.5');
  const loose = words.map((_, i) => (i % 3 === 2 ? '0' : '1')).join('');
  assert.equal(run(loose), 2, 'short runs with a third of the words changed: no penalty');
});

test('Content checks: review question, concrete future study, and primary studies described with details', async () => {
  const { checkReviewQuestion, checkFutureStudy, checkPrimaryStudyDetail } = await import('../src/utils/contentChecks.js');
  const build = (intro, body, discussion) => {
    const paras = paperWith(intro, body);
    paras.splice(paras.length - REFS.length - 1, 0, { text: 'Discussion', isHeading: true }, { text: discussion });
    return gradePaper(paras);
  };
  const statement = 'Fungi move water between trees (Adams et al., 2023). This review examines how drought changes fungal networks.';
  const question = 'Fungi move water between trees (Adams et al., 2023). How does drought change fungal networks?';
  const vague = 'Both themes show fungi matter. More research should be done on how fungi respond to drought.';
  const concrete = 'Future studies should compare watered and droughted plots over 3 years, measuring network size against a control group.';
  const thin = 'Adams et al. (2023) say fungi help trees. Baker and Ng (2024) saw more fungi in wet soil.';
  const rich =
    'Adams et al. (2023) exposed 40 seedlings to drought for 12 weeks and measured 30% less water transfer. Baker and Ng (2024) sampled 18 plots and found networks twice as large after rain.';

  const a = build(statement, thin, vague);
  assert.equal(checkReviewQuestion(a.l1)?.criterionId, 'intro_p3');
  assert.equal(checkFutureStudy(a.l1)?.criterionId, 'disc_p3');
  const refs = a.l2.references.map((r) => ({ ...r, declaredType: 'primary' }));
  assert.equal(checkPrimaryStudyDetail(a.l1, { ...a.l2, references: refs })?.criterionId, 'body_evidence');
  const cats = a.baseline.rubricScores.flatMap((s) => s.deductionReasons.map((r) => r.category));
  assert.ok(cats.includes('Paragraph 3: no review question') && cats.includes('Paragraph 3: future study not concrete'), cats.join(' | '));

  const b = build(question, rich, concrete);
  assert.equal(checkReviewQuestion(b.l1), null);
  assert.equal(checkFutureStudy(b.l1), null);
  const named = build(question, rich, 'Next, studies should check root tissue for faster cell division and stress markers after salt exposure.');
  assert.equal(checkFutureStudy(named.l1), null, 'names the tissue, the exposure and what to look for');
  const refsB = b.l2.references.map((r) => ({ ...r, declaredType: 'primary' }));
  assert.equal(checkPrimaryStudyDetail(b.l1, { ...b.l2, references: refsB }), null);
});

test('Acronyms: "conditions such as anemia, PCOS, and asthma" is a list, not a definition of PCOS', () => {
  const paras = paperWith(
    'Fungi move water between trees (Adams et al., 2023). How does drought change these networks?',
    'Dry seasons were linked to polycystic ovarian syndrome in one survey (Baker and Ng, 2024). Other conditions such as anemia, PCOS, and asthma were tracked too (Baker and Ng, 2024).',
  );
  const { wc } = gradePaper(paras);
  assert.ok(wc.acronymErrors.some((e) => e.acronymBase === 'PCOS'), JSON.stringify(wc.acronymErrors));
});

test('Voice checks: overstated certainty per section, "you" once, quotes ignored; a short Discussion is a note', async () => {
  const { checkOverstatedCertainty, checkSecondPerson, checkDiscussionParagraphs } = await import('../src/utils/contentChecks.js');
  const intro = 'If you water a tree, fungi help it (Adams et al., 2023). It is certain that fungi matter. How does drought change them?';
  const body = 'Network size undeniably grew with rain (Baker and Ng, 2024). One grower said fungi “certainly help your trees” (Baker and Ng, 2024).';
  const paras = paperWith(intro, body);
  paras.splice(paras.length - REFS.length - 1, 0, { text: 'Discussion', isHeading: true }, { text: 'Both themes show fungi matter.' });
  const { l1, baseline } = gradePaper(paras);

  const certainty = checkOverstatedCertainty(l1);
  assert.deepEqual(certainty.map((f) => [f.sectionId, f.criterionId, f.points]), [
    ['introduction', 'intro_voice', 0.5],
    ['body', 'body_voice', 0.5],
  ]);
  assert.match(certainty[1].explanation, /"undeniably"/);
  assert.doesNotMatch(certainty[1].explanation, /"certainly"/, 'quoted words are not the student\'s claim');

  const you = checkSecondPerson(l1);
  assert.equal(you.sectionId, 'introduction');
  assert.equal(you.points, 0.5);

  const short = checkDiscussionParagraphs(l1);
  assert.equal(short.note, true);
  const disc = baseline.rubricScores.find((s) => s.sectionId === 'discussion');
  assert.ok(!disc.deductionReasons.some((r) => /fewer than 3/.test(r.category)));
  assert.ok(disc.coachingTips.some((t) => /give it 3/.test(t)));
});

test('Persuasive tone: 3+ sentences telling the reader what to do in one section cost -0.5; research advice does not count', async () => {
  const { checkAdvocacyTone } = await import('../src/utils/contentChecks.js');
  const preachy =
    'Gardeners must water their trees more (Baker and Ng, 2024). Homeowners need to plant fungi-friendly soil. It is vital that towns protect old trees. Future studies should compare dry and wet plots.';
  const calm =
    'Network size grew with rain (Baker and Ng, 2024). Future studies should compare dry and wet plots. Researchers need to test more sites. Gardeners should mulch.';
  const intro = 'Fungi move water between trees (Adams et al., 2023). How does drought change them?';
  const a = checkAdvocacyTone(gradePaper(paperWith(intro, preachy)).l1);
  assert.deepEqual(a.map((f) => [f.sectionId, f.criterionId, f.points]), [['body', 'body_voice', 0.5]]);
  assert.match(a[0].explanation, /^3 sentences/);
  assert.deepEqual(checkAdvocacyTone(gradePaper(paperWith(intro, calm)).l1), [], 'only 1 non-research directive');
  const overlap = preachy.replace('It is vital that towns protect old trees.', 'It is undeniably vital that towns protect old trees.');
  assert.deepEqual(checkAdvocacyTone(gradePaper(paperWith(intro, overlap)).l1), [], 'a sentence charged for certainty is not counted twice');
});

test('Locked originality exclusions: definitions are a verify note; official names and study-design phrasing are not copied words', () => {
  const run = (sentence, highlighted) => {
    const intro = `Fungi move water between trees (Adams et al., 2023). ${sentence} How does drought change fungal networks?`;
    const words = highlighted.split(' ');
    const { baseline } = gradePaper(paperWith(intro), {
      turnitinMatches: [{ number: 5, matchedWords: words.length, pieces: [{ text: highlighted, matchedWords: words.length, spanWords: words.length, hits: '1'.repeat(words.length) }] }],
    });
    const intr = baseline.rubricScores.find((s) => s.sectionId === 'introduction');
    return { voice: intr.subCriteria.find((c) => c.id === 'intro_voice').earnedPoints, tips: intr.coachingTips, findings: baseline.academicIntegrityFindings };
  };

  const def = 'Root rot is caused by a soil water mold that attacks the young roots of many trees.';
  const d = run(def, 'is caused by a soil water mold that attacks the young roots of many');
  assert.equal(d.voice, 2, 'a 13-word definition is not charged before the source is checked');
  assert.ok(d.tips.some((t) => /a definition close to Turnitin match #5/.test(t) && /verify the source/.test(t)));
  assert.ok(d.findings.some((f) => /Basic Definition/.test(f.type)));

  const named = 'Stress was scored with the Forest Drought Stress Survey in the watered plots and the control group of plots.';
  assert.equal(run(named, 'scored with the Forest Drought Stress Survey in the watered plots and the control group').voice, 2, 'names and design phrases do not count');

  const plain = 'Older trees passed more water to younger trees during the hottest weeks of the long dry summer.';
  assert.equal(run(plain, 'passed more water to younger trees during the hottest weeks of the long').voice, 1.5, '12 ordinary copied words: -0.5');
});
