/**
 * Regression tests from real BIOS 200 submissions (Google Docs PDF exports and Word files).
 * Layouts, fonts, heading placement, and bibliography entries (published citations) mirror the real
 * papers; student names, titles, headings, and prose are placeholders so no student work is stored here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_CONFIG } from '../src/data/rubric.js';
import {
  buildPdfParagraphs,
  extractPdfFillRects,
  pageHasImage,
  unreadablePdfMessage,
  detectStudentName,
  detectPaperTitle,
  parseDocxDocumentXml,
} from '../src/utils/documentParser.js';
import { runLayer1Analysis, scanDirectQuotations } from '../src/utils/complianceAndForensics.js';
import { runLayer2Analysis } from '../src/utils/pechenikLinter.js';
import { runWritingConsistencyAnalysis } from '../src/utils/writingConsistency.js';
import { runStylometryAnalysis } from '../src/utils/stylometry.js';
import { computeDeterministicBaseline } from '../src/utils/geminiGrader.js';

// --- Synthetic pdf.js text content, laid out like a Google Docs PDF export -----------------------
// Google Docs emits an empty end-of-line item, then the line's text, for each line.
const BODY = 'g_d0_f2';
const TITLE = 'g_d0_f3'; // bold
const HEAD = 'g_d0_f4'; // bold italic
const PAGE_NUM = 'g_d0_f1';
const LINE_GAP = 27.6;

const pdfLine = (text, x, y, width, font = BODY) => [
  { str: '', transform: [1, 0, 0, 1, x, y], width: 0, fontName: font, hasEOL: true },
  { str: text, transform: [1, 0, 0, 1, x, y], width, fontName: font, hasEOL: false },
];

let fillerCounter = 0;
/** A body paragraph: indented first line, full-width lines, last line ends with a period. */
function prose(startY, lineCount, { lastLineFull = false } = {}) {
  const items = [];
  for (let i = 0; i < lineCount; i += 1) {
    fillerCounter += 1;
    const isFirst = i === 0;
    const isLast = i === lineCount - 1;
    const text = isLast
      ? `filler sentence ${fillerCounter} closes this paragraph about exercise and mood.`
      : `${isFirst ? 'Placeholder' : 'placeholder'} prose line ${fillerCounter} about exercise, hormones, and postpartum`;
    const width = isFirst ? 410 : isLast && !lastLineFull ? 260 : 455;
    items.push(...pdfLine(text, isFirst ? 108 : 72, startY - i * LINE_GAP, width));
  }
  return { items, nextY: startY - lineCount * LINE_GAP };
}

function buildGoogleDocsLayoutPages() {
  fillerCounter = 0;
  const pages = [];

  // Page 1: four short front-matter lines, bold title, bold-italic "Abstract", abstract paragraph
  let p = [
    { str: '1', transform: [1, 0, 0, 1, 534, 746], width: 6, fontName: PAGE_NUM, hasEOL: false },
    ...pdfLine('Jane Doe', 72, 709, 50),
    ...pdfLine('Dr. Rivera', 72, 681, 36),
    ...pdfLine('BIOS 200', 72, 654, 48),
    ...pdfLine('9 March 2026', 72, 626, 93),
    ...pdfLine('Exploring the Effects of Daily Activity on Adolescent Stress and Its Biological Markers', 72, 598, 441, TITLE),
    ...pdfLine('Abstract', 72, 571, 41, HEAD),
  ];
  p.push(...prose(543, 6).items);
  pages.push({ items: p });

  // Page 2: Introduction (2 paragraphs, the second ending on a full-width line), then a
  // two-line bold-italic Theme 1 heading whose second line starts lowercase, then a body paragraph
  // that runs to the bottom of the page and continues on page 3.
  p = [
    { str: '2', transform: [1, 0, 0, 1, 534, 746], width: 6, fontName: PAGE_NUM, hasEOL: false },
    ...pdfLine('Introduction', 72, 709, 64, HEAD),
  ];
  let block = prose(681, 4);
  p.push(...block.items);
  block = prose(block.nextY, 4, { lastLineFull: true });
  p.push(...block.items);
  p.push(...pdfLine('Sleep and Daily Activity Are Linked to Lower Stress Scores in Adolescents and Young Adults, but', 72, 378, 455, HEAD));
  p.push(...pdfLine('the Size of the Effect Varies by Activity', 72, 350, 196, HEAD));
  p.push(...prose(310, 8, { lastLineFull: true }).items);
  pages.push({ items: p });

  // Page 3: continuation of the page-2 paragraph (unindented, starts with a capital letter),
  // one-line Theme 2 heading, then Integration and Conclusion sections (two paragraphs each)
  p = [
    { str: '3', transform: [1, 0, 0, 1, 534, 746], width: 6, fontName: PAGE_NUM, hasEOL: false },
    ...pdfLine('These continuation words finish the paragraph that started on the previous page of the', 72, 709, 458),
    ...pdfLine('paper.', 72, 681, 30),
    ...pdfLine('Hormonal and Inflammatory Markers Related to Adolescent Stress', 72, 641, 400, HEAD),
  ];
  block = prose(613, 3);
  p.push(...block.items);
  block = prose(block.nextY, 3);
  p.push(...block.items);
  p.push(...pdfLine('Integration', 72, block.nextY, 56, HEAD));
  block = prose(block.nextY - LINE_GAP, 2);
  p.push(...block.items);
  block = prose(block.nextY, 2);
  p.push(...block.items);
  pages.push({ items: p });

  // Page 4: Conclusion and the start of the bibliography (hanging-indent entries)
  p = [
    { str: '4', transform: [1, 0, 0, 1, 534, 746], width: 6, fontName: PAGE_NUM, hasEOL: false },
    ...pdfLine('Conclusion', 72, 709, 52, HEAD),
  ];
  block = prose(681, 3);
  p.push(...block.items);
  block = prose(block.nextY, 3);
  p.push(...block.items);
  pages.push({ items: p });

  pages.push({
    items: [
      { str: '5', transform: [1, 0, 0, 1, 534, 746], width: 6, fontName: PAGE_NUM, hasEOL: false },
      ...pdfLine('Bibliography', 272, 709, 67, TITLE),
      ...pdfLine('Chalmers, J., et al. 2021. Mums on the Move: A pilot randomised controlled trial of a', 72, 669, 411),
      ...pdfLine('home-based physical activity intervention for mothers at risk of postnatal depression.', 108, 642, 409),
      ...pdfLine('Midwifery 99: 102898. https://doi.org/10.1016/j.midw.2020.102898', 108, 614, 325),
      ...pdfLine('Hwang, D.J., Cho, J.Y., and Hyun, A.H. 2024. Contactless exercise intervention in the prenatal', 72, 574, 455),
      ...pdfLine('and postnatal period during COVID-19 lowers the risk of postpartum depression. Sci.', 108, 547, 411),
      ...pdfLine('Rep. 14: 9780. https://doi.org/10.1038/s41598-024-60658-7', 108, 519, 300),
    ],
  });
  return pages;
}

const THEME_1 =
  'Sleep and Daily Activity Are Linked to Lower Stress Scores in Adolescents and Young Adults, but the Size of the Effect Varies by Activity';
const THEME_2 = 'Hormonal and Inflammatory Markers Related to Adolescent Stress';
const TITLE_TEXT = 'Exploring the Effects of Daily Activity on Adolescent Stress and Its Biological Markers';

test('PDF export: front-matter lines, bold title, and bold-italic theme headings become their own paragraphs', () => {
  const paras = buildPdfParagraphs(buildGoogleDocsLayoutPages());
  const texts = paras.map((p) => p.text);

  // Name, instructor, course, and date are no longer glued into one line
  assert.deepEqual(texts.slice(0, 4), ['Jane Doe', 'Dr. Rivera', 'BIOS 200', '9 March 2026']);
  assert.equal(texts[4], TITLE_TEXT);
  assert.equal(paras[4].isHeading, true);

  // The two-line Theme 1 heading is one heading paragraph, separate from the paragraph before it
  const t1 = texts.indexOf(THEME_1);
  assert.ok(t1 > 0, `Theme 1 heading should be its own paragraph: ${JSON.stringify(texts)}`);
  assert.equal(paras[t1].isHeading, true);
  assert.ok(texts[t1 - 1].endsWith('closes this paragraph about exercise and mood.'));

  // The body paragraph that continues onto the next page (unindented, capitalized) is rejoined
  assert.match(texts[t1 + 1], /^Placeholder prose line .* These continuation words finish the paragraph .* paper\.$/);

  const t2 = texts.indexOf(THEME_2);
  assert.ok(t2 > t1 + 1 && paras[t2].isHeading, 'Theme 2 heading should be its own heading paragraph');

  // Bibliography entries keep their hanging-indent continuation lines
  const bibIdx = texts.indexOf('Bibliography');
  assert.equal(paras.length - bibIdx - 1, 2);
  assert.match(texts[bibIdx + 1], /^Chalmers, J\., et al\. 2021\. .* https:\/\/doi\.org\/10\.1016\/j\.midw\.2020\.102898$/);
  assert.equal(paras[bibIdx + 1].hasHangingIndent, true);
});

test('PDF export: student name, title, and all six sections (with descriptive theme headings) are detected', () => {
  const paras = buildPdfParagraphs(buildGoogleDocsLayoutPages());
  const rawText = paras.map((p) => p.text).join('\n\n');
  const studentName = detectStudentName(rawText, '6fb1a7f1-annotated-BIOS200_final_paper_1__1.pdf');
  assert.equal(studentName, 'Jane Doe');
  assert.equal(detectPaperTitle(rawText, studentName), TITLE_TEXT);

  const l1 = runLayer1Analysis(
    { fileName: 'paper.pdf', fileType: 'pdf', studentName, rawText, paragraphMeta: paras, metadata: { fileType: 'pdf' } },
    DEFAULT_CONFIG,
  );
  const { sectionCheck, split } = l1;
  assert.deepEqual(sectionCheck.missingSections, []);
  assert.equal(sectionCheck.sections.find((s) => s.id === 'body').themeHeadingsCount, 2);

  const sectionOf = (startsWith) => {
    const p = split.manuscriptParagraphs.find((x) => x.text.startsWith(startsWith));
    return sectionCheck.paragraphSections[p.index];
  };
  assert.equal(sectionOf(THEME_1), 'body');
  assert.equal(sectionOf(THEME_2), 'body');
  assert.equal(sectionOf('Integration'), 'faith_science');
  assert.equal(sectionOf('Conclusion'), 'discussion');
  const introCount = split.manuscriptParagraphs.filter((p) => sectionCheck.paragraphSections[p.index] === 'introduction').length;
  assert.equal(introCount, 3, 'Introduction = heading + 2 paragraphs; theme paragraphs must not be counted as Introduction');
});

test('Paper title skips dates written like "March 3rd, 2026" or "3/4/26" and word-count lines', () => {
  const text = ['Sam Park', 'March 3rd, 2026', 'Bios 200', 'Recent advances in soil fungus research and crop health', 'Abstract'].join('\n\n');
  assert.equal(detectPaperTitle(text, 'Sam Park'), 'Recent advances in soil fungus research and crop health');
  const text2 = ['Sam Park', 'Dr. Rivera', 'BIOS 200', '3/4/26', 'Word Count: 2045', 'Microbial Communities in Urban Garden Soil', 'Abstract'].join('\n\n');
  assert.equal(detectPaperTitle(text2, 'Sam Park'), 'Microbial Communities in Urban Garden Soil');
});

test('Word files: bold or Heading-styled short paragraphs are flagged as headings', () => {
  const xml = [
    '<w:document><w:body>',
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Community Outreach and Follow-Up Care</w:t></w:r></w:p>',
    '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Seasonal Effects of Soil Fungi</w:t></w:r></w:p>',
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold sentence that ends with a period.</w:t></w:r></w:p>',
    '<w:p><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t>Not bold</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Ordinary body text paragraph.</w:t></w:r></w:p>',
    '</w:body></w:document>',
  ].join('');
  assert.deepEqual(parseDocxDocumentXml(xml).map((p) => p.isHeading), [true, true, false, false, false]);
});

test('Sections: "Faith Integration" heading, inline "Conclusion:" label, and an untitled-keyword theme heading are recognized', () => {
  const longPara = (topic) =>
    `${topic} paragraph text that is long enough to read as body prose rather than a heading. `.repeat(5).trim();
  const rawText = [
    'Abstract',
    longPara('Abstract'),
    'Introduction',
    longPara('Introduction'),
    'Seasonal Physiological and Behavioral Changes in Soil Fungi',
    longPara('Theme one'),
    'Urban Runoff and Its Effects on Fungal Diversity',
    longPara('Theme two'),
    'Faith Integration',
    longPara('Faith'),
    `Conclusion:${longPara('Conclusion')}`,
    'References',
    'Smith, J. 2022. Sample study. Science 375: 100-105. https://doi.org/10.1126/science.0000001',
    'Jones, K. 2023. Another study. Science 380: 10-15. https://doi.org/10.1126/science.0000002',
  ].join('\n\n');
  const l1 = runLayer1Analysis(
    { fileName: 'p.docx', fileType: 'docx', studentName: 'X', rawText, metadata: { fileType: 'docx' } },
    DEFAULT_CONFIG,
  );
  assert.deepEqual(l1.sectionCheck.missingSections, []);
  const sec = (start) =>
    l1.sectionCheck.paragraphSections[l1.split.manuscriptParagraphs.find((p) => p.text.startsWith(start)).index];
  assert.equal(sec('Seasonal Physiological'), 'body');
  assert.equal(sec('Theme two'), 'body');
  assert.equal(sec('Faith Integration'), 'faith_science');
  assert.equal(sec('Conclusion:'), 'discussion');
  assert.equal(sec('Introduction paragraph'), 'introduction');
});

test('Acronyms: hyphenated term "(HPA)" and comma-style "factor, BDNF," definitions are recognized', () => {
  const rawText = [
    'Abstract',
    'Exercise may reduce postpartum depression in mothers through stress pathways.',
    'Introduction',
    'Stress signals travel along the Hypothalamic-Pituitary-Adrenal (HPA) axis. Long-term stress can wear down the HPA axis. Repeated HPA activation reduces brain-derived neurotrophic factor, BDNF, a protein that neurons rely on. Low BDNF is linked to smaller hippocampal neurons.',
    'Theme 1',
    'Exercise could affect cortisol and the HPA axis in pregnant women across many different studies and settings.',
    'Conclusion',
    'Exercise may alter cortisol and the HPA axis, but the mechanisms remain unclear in current research.',
    'Bibliography',
    'Smith, J. 2022. Sample study. Science 375: 100-105. https://doi.org/10.1126/science.0000001',
  ].join('\n\n');
  const l1 = runLayer1Analysis(
    { fileName: 'p.docx', fileType: 'docx', studentName: 'X', rawText, metadata: { fileType: 'docx' } },
    DEFAULT_CONFIG,
  );
  const wc = runWritingConsistencyAnalysis(l1, runLayer2Analysis(l1));
  assert.deepEqual(
    wc.acronymErrors.filter((e) => /HPA|BDNF/.test(e.original)),
    [],
    'HPA is defined and BDNF is used after its definition — neither should be flagged',
  );
  assert.ok(wc.definedAcronyms.some((d) => d.acronym === 'HPA' && d.term === 'Hypothalamic-Pituitary-Adrenal'));
  assert.ok(wc.definedAcronyms.some((d) => d.acronym === 'BDNF'));
});

// Bibliography entries from the paper (published citations, not student prose)
const CHALMERS =
  'Chalmers, J., et al. 2021. Mums on the Move: A pilot randomised controlled trial of a home-based physical activity intervention for mothers at risk of postnatal depression. Midwifery 99: 102898. https://doi.org/10.1016/j.midw.2020.102898';
const TEYCHENNE =
  'Teychenne, M., G. Abbott, L.D. Stephens, R.S. Opie, E.K. Olander, L. Brennan, P. van der Pligt, M. Apostolopoulos, and K. Ball. 2021. Mums on the move: A pilot randomised controlled trial of a home-based physical activity intervention for mothers at risk of postnatal depression. Midwifery 93:102898. https://doi.org/10.1016/j.midw.2020.102898';
const HWANG =
  'Hwang, D.J., Cho, J.Y., and Hyun, A.H. 2024. Contactless exercise intervention in the prenatal and postnatal period during COVID-19 lowers the risk of postpartum depression. Sci. Rep. 14: 9780. https://doi.org/10.1038/s41598-024-60658-7';
const ZHU =
  'Zhu, Y., Yang, W., Li, N., Yang, J., Yang, J., Zheng, Y., Chen, W., Yang, Y., Liu, Y., and Zhao, Y. 2025. Comparative effectiveness of non-pharmacological interventions for postpartum depression and anxiety: A network meta-analysis. Neuropsychiatr. Dis. Treat. 21: 2817–2834. https://doi.org/10.2147/NDT.S549504';
const DHAR =
  'Dhar, P., O’Hely, M., and Sominsky, L. 2026. Physical activity during pregnancy and perinatal depression risk: A population-based cohort study. Brain Behav. Immun. 136: 106784. https://doi.org/10.1016/j.bbi.2026.106784';
const PAGINATED_NO_ISSUE =
  'Singh, B., Olds, T., and Maher, C. 2023. Effectiveness of physical activity interventions for improving depression, anxiety and distress: An overview of systematic reviews. Br. J. Sports Med. 57: 1203–1209. https://doi.org/10.1136/bjsports-2022-106195';

function analyzeBibliography(refs) {
  const rawText = [
    'Abstract',
    'Exercise may reduce postpartum depression (Chalmers et al., 2021; Teychenne et al., 2021; Hwang et al., 2024).',
    'Introduction',
    'Further work examined interventions (Zhu et al., 2025; Dhar et al., 2026; Singh et al., 2023).',
    'Bibliography',
    ...refs,
  ].join('\n\n');
  const paper = { fileName: 'p.pdf', fileType: 'pdf', studentName: 'X', rawText, metadata: { fileType: 'pdf' } };
  const l1 = runLayer1Analysis(paper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  return { paper, l1, l2 };
}

test('Bibliography: no "missing issue number" for article-numbered or volume-only journals; page ranges still checked', () => {
  const { l2 } = analyzeBibliography([DHAR, HWANG, PAGINATED_NO_ISSUE, ZHU]);
  const issueErrs = (author) =>
    l2.references.find((r) => r.firstAuthorLast === author).errors.filter((e) => /Missing issue number/.test(e));
  assert.deepEqual(issueErrs('Hwang'), [], 'Sci. Rep. uses article numbers (14: 9780)');
  assert.deepEqual(issueErrs('Dhar'), [], 'Brain Behav. Immun. article number (136: 106784)');
  assert.deepEqual(issueErrs('Zhu'), [], 'Neuropsychiatr. Dis. Treat. is volume-only');
  assert.equal(issueErrs('Singh').length, 1, 'A page range without an issue is still flagged');
});

test('Duplicate DOI: both entries are flagged, neither is singled out for removal, and it is not double-penalized', () => {
  const { paper, l1, l2 } = analyzeBibliography([CHALMERS, HWANG, TEYCHENNE]);
  const chalmers = l2.references.find((r) => r.firstAuthorLast === 'Chalmers');
  const teychenne = l2.references.find((r) => r.firstAuthorLast === 'Teychenne');

  assert.match(chalmers.duplicateDoiNote, /Same DOI .* as "Teychenne \(2021\)"/);
  assert.match(teychenne.duplicateDoiNote, /Same DOI .* as "Chalmers \(2021\)"/);
  assert.ok(!teychenne.errors.some((e) => /DOI/.test(e)), 'Duplicate is not also counted as a Pechenik formatting error');
  assert.equal(l2.duplicateReferences.length, 1, 'The pair still counts as one source');

  const dupListErr = l2.referenceListErrors.find((e) => e.rule === 'duplicate_doi');
  assert.match(dupListErr.message, /"Chalmers \(2021\)" and "Teychenne \(2021\)" share the same DOI/);

  const stylo = runStylometryAnalysis(l1, l2, {});
  const baseline = computeDeterministicBaseline(paper, l1, l2, {}, stylo, DEFAULT_CONFIG);
  const dupError = baseline.errorsByCategory.missing_duplicate_unused_refs.find((e) => /share DOI/.test(e.explanation));
  assert.ok(dupError, 'Duplicate DOI deduction is reported');
  assert.match(dupError.location, /Chalmers \(2021\) \/ Teychenne \(2021\)/);
  assert.doesNotMatch(dupError.correction, /Remove the duplicate/);
  assert.ok(
    !baseline.errorsByCategory.pechenik_bibliography.some((e) => /DOI/.test(e.explanation)),
    'No formatting deduction for the duplicate DOI',
  );
});

test('Quotes: short uncited phrases are not scientific quotes; Scripture introduced a sentence earlier is permitted', () => {
  const paras = [
    { index: 0, text: 'Burnout is not a sign of laziness. Nobody can just "shake it off." Several factors are involved.' },
    {
      index: 1,
      text: 'Runoff carries residue from one plot into every plot downhill. Paul makes a similar point in 1 Corinthians 12:26, writing to a divided church about how closely its members depend on one another, when he states: “If one member suffers, all suffer together.” Both ideas matter.',
    },
    { index: 2, text: 'Microglia act as "resident macrophages of the brain" (Smith et al., 2020).' },
    { index: 3, text: 'The authors wrote that "microglia continuously survey synapses and clear cellular debris" in healthy brains.' },
  ];
  const sections = { 0: 'faith_science', 1: 'faith_science', 2: 'body', 3: 'body' };
  const { scientificQuotes, permittedBiblicalQuotes } = scanDirectQuotations(paras, sections);

  assert.deepEqual(
    scientificQuotes.map((q) => q.paragraphIndex),
    [2, 3],
    'Only the cited short quote and the long uncited quote are scientific quotes',
  );
  assert.deepEqual(permittedBiblicalQuotes.map((q) => q.paragraphIndex), [1]);
});

// --- Citation and bibliography styles from the second batch of papers ----------------------------
// Bibliography entries are published citations; body sentences are filler around the citation forms.

function analyzePaper(bodyParas, bibParas) {
  const paragraphMeta = [
    { text: 'Abstract', isHeading: true },
    { text: 'This review summarizes recent studies on the topic. '.repeat(4).trim() },
    { text: 'Introduction', isHeading: true },
    ...bodyParas.map((text) => ({ text })),
    { text: 'Bibliography', isHeading: true },
    ...bibParas.map((p) => (typeof p === 'string' ? { text: p } : p)),
  ].map((p) => ({ highlightColor: null, italicSpans: null, hasHangingIndent: null, ...p }));
  const paper = {
    fileName: 'p.docx',
    fileType: 'docx',
    studentName: 'Sam Park',
    rawText: paragraphMeta.map((p) => p.text).join('\n\n'),
    paragraphMeta,
    metadata: { fileType: 'docx' },
  };
  const l1 = runLayer1Analysis(paper, DEFAULT_CONFIG);
  const l2 = runLayer2Analysis(l1);
  const baseline = () =>
    computeDeterministicBaseline(
      paper,
      l1,
      l2,
      {},
      runStylometryAnalysis(l1, l2, {}),
      DEFAULT_CONFIG,
      runWritingConsistencyAnalysis(l1, l2),
    );
  return { paper, l1, l2, baseline };
}

const STRAW = 'Straw, E.A., Stanley, D.A. 2025. An introduction to bee and pesticide research. J. Appl. Ecol. 62(1): 19-27. https://doi.org/10.1111/1365-2664.14834';
const RAINE = 'Raine, N.E., Rundlöf, M. 2024. Pesticide exposure and effects on non-Apis bees. Annu. Rev. Entomol. 69(1): 551-576. https://doi.org/10.1146/annurev-ento-040323-020625';
const LASSOTA = 'Lassota, A., Hodge, J.J.L., Soller, M. 2025. Assessing species-specific neonicotinoid toxicity using cross-species chimeric nicotinic acetylcholine receptors in a Drosophila model. Sci. Rep. 15: 36252. https://doi.org/10.1038/s41598-025-20212-5';

test('Narrative citations written with initials ("Straw E A. (2025)") are found, matched, and corrected', () => {
  const { l2, baseline } = analyzePaper(
    [
      'A recent overview, Straw E A. (2025), describes how the field has grown.',
      'Exposure routes are summarized in Raine N E. (2024), and receptor differences in Lassota A. (2025).',
      'Mortality differed among species in Jütte T. (2023).',
      'Colony-level measurements were repeated in Jütte T. (2023).',
    ],
    [LASSOTA, RAINE, STRAW],
  );
  const msgs = l2.inTextErrors.map((e) => e.message);
  assert.ok(msgs.includes('Drop the initials in "Straw E A. (2025)"; write "Straw and Stanley (2025)".'));
  assert.ok(msgs.includes('Drop the initials in "Raine N E. (2024)"; write "Raine and Rundlöf (2024)".'), 'non-ASCII co-author');
  assert.ok(msgs.includes('Drop the initials in "Lassota A. (2025)"; write "Lassota et al. (2025)".'));
  assert.equal(l2.crossCheck.unusedReferences.length, 0, 'Every listed source is cited');
  assert.deepEqual(
    [...new Set(l2.crossCheck.orphanCitations.map((c) => c.firstAuthor))],
    ['Jütte'],
    'A source missing from the bibliography is found',
  );

  const b = baseline();
  const missing = b.errorsByCategory.missing_duplicate_unused_refs;
  assert.equal(missing.reduce((s, e) => s + e.deduction, 0), 1.5, 'The missing source is deducted once, not per citation');
  const inText = b.errorsByCategory.pechenik_intext;
  assert.equal(inText.length, 5, 'Every citation with initials is still listed');
  assert.deepEqual(inText.map((e) => e.deduction), [1, 0, 0, 0, 0], 'The same mistake throughout counts once (-1)');
});

const ATIEH = '2. Atieh, O., Azzi, N.M., Raad, G. 2024. Paternal peri-conceptional metabolic health and congenital heart disease. Ann. Med. Surg. 13(2): 34-44. https://doi.org/10.1016/j.amsu.2024.01.004';
const JAHAN = '3. Jahan-Mihan, A., Leftwich, J., Griggs, J. 2024. The impact of parental preconception nutrition, body weight, and exercise habits on offspring health outcomes: a narrative review. Nutrients 16(24): 4276. https://doi.org/10.3390/nu16244276';
const RABIEI = '1. Abbasi, Z., Rabiei, Z., Ghiasi, A. 2022. Exploring the reproductive health needs of men in the preconception period: a qualitative study. J. Educ. Health Promot. 11(1): 210. 10.4103/jehp.jehp_58_22';
const SU = '4. Su, L., Patti, M.E. 2019. Paternal nongenetic intergenerational transmission of metabolic disease risk. Curr. Diab. Rep. 19(7): 38. https://doi.org/10.1007/s11892-019-1163-0';

test('Numbered bibliography and year-less citations placed after the period are caught', () => {
  const { l2, baseline } = analyzePaper(
    [
      'Fathers with healthier habits had children with lower risk of heart defects. (Atieh et al) The effect was modest.',
      'Diet before conception shaped later outcomes. (Jahan-Milhan et al) Other factors also matter.',
      'Education programs improved preparation for parenthood. (Abbasi et al) More work is needed.',
    ],
    [RABIEI, ATIEH, JAHAN, SU],
  );
  assert.deepEqual(
    l2.references.map((r) => r.firstAuthorLast),
    ['Abbasi', 'Atieh', 'Jahan-Mihan', 'Su'],
    'Each numbered entry is its own reference, even after a bare DOI',
  );
  assert.ok(l2.referenceListErrors.some((e) => e.rule === 'numbered_entries'));
  assert.ok(l2.references[0].errors.some((e) => /not formatted as an active URL/.test(e)), 'A bare DOI is a DOI without a link');

  assert.ok(l2.inTextErrors.some((e) => e.message === 'Missing publication year in "(Atieh et al)"; write "(Atieh et al., 2024)".'));
  assert.equal(l2.inTextErrors.filter((e) => e.rule === 'citation_after_period').length, 3);
  assert.deepEqual(l2.crossCheck.unusedReferences.map((r) => r.firstAuthorLast), ['Jahan-Mihan', 'Su']);

  const b = baseline();
  const misspelled = b.errorsByCategory.missing_duplicate_unused_refs.find((e) => /Jahan-Mihan/.test(e.location));
  assert.match(misspelled.explanation, /misspelled name/);
  assert.equal(misspelled.deduction, 0, 'The misspelling is deducted under spelling, not again here');
  assert.ok(b.errorsByCategory.spelling_typos.some((e) => /Jahan-Milhan/.test(e.explanation)));
});

const SANTALIZ = 'Santaliz Casiano, A., Lee, A., Teteh, D., Madak Erdogan, Z., Treviño, L. 2022. Endocrine-disrupting chemicals and breast cancer: disparities in exposure and importance of research inclusivity. Endocrinology 163(5): bqac034. https://doi.org/10.1210/endocr/bqac034';
const MOROZOVA = 'Morozova, E., Kariagina, A., Busch, C., Schwartz, R.C. 2024. Benzophenone-3 alters expression of genes encoding vascularization functions during mammary tumorigenesis. Food Chem. Toxicol.186: 114540. https://doi.org/10.1016/j.fct.2024.114540';
const MUSTIELES = 'Mustieles, V., Balogh, R.K., Andersson, A.M. 2023. Benzophenone-3: comprehensive review of the toxicological and human evidence with meta-analysis of human biomonitoring studies. Environ. Int. 173: 107739. https://doi.org/10.1016/j.envint.2023.107739';
const GAO = 'Gao, H., Yang, X., Yang, Y. 2025. Pubertal low dose exposure to benzophenone-3 alters murine mammary stem cell functions. Ecotoxicol. Environ. Saf. 292: 117982. https://doi.org/10.1016/j.ecoenv.2025.117982';

test('Two-word surnames, "Citations: N" notes, possessive citations, and highlight-coded article types', () => {
  const PRIMARY = 'FFF2CC';
  const REVIEW = 'CFE2F3';
  const { l2 } = analyzePaper(
    [
      'Responses differ across populations (Santaliz Casiano et al., 2022). Exposure is widespread (Mustieles et al., 2023).',
      'Morozova et al.’s (2024) results point the same way, and Gao et al. (2025) found changes in stem cells.',
    ],
    [
      { text: GAO, highlightColor: PRIMARY },
      { text: 'Citations: 6' },
      { text: MOROZOVA, highlightColor: PRIMARY },
      { text: 'Citations: 1' },
      { text: MUSTIELES, highlightColor: REVIEW },
      { text: 'Citations: 2' },
      { text: SANTALIZ, highlightColor: REVIEW },
      { text: 'Citations: 1' },
    ],
  );
  assert.deepEqual(l2.references.map((r) => r.firstAuthorLast), ['Gao', 'Morozova', 'Mustieles', 'Santaliz Casiano']);
  assert.ok(l2.references.every((r) => !r.raw.includes('Citations:')), '"Citations: N" notes are not part of an entry');
  assert.ok(!l2.references[1].errors.some((e) => /Missing volume/.test(e)), '"Toxicol.186: 114540" still has a volume');
  assert.equal(l2.crossCheck.unusedReferences.length, 0, 'Possessive and two-word-surname citations are matched');
  assert.equal(l2.crossCheck.orphanCitations.length, 0);
  assert.deepEqual(
    l2.references.map((r) => r.declaredType),
    ['primary', 'primary', 'review', 'review'],
    'The highlight color whose entries are reviews means "review"',
  );
});

test('PDF highlights: colored fill rectangles are read and attached to bibliography entries', async () => {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const BLUE = [109, 158, 235];
  const YELLOW = [241, 194, 50];
  // Google Docs flips the page, then paints each highlight as a scaled rectangle before the text
  const fnArray = [OPS.transform];
  const argsArray = [[1, 0, 0, -1, 0, 792]];
  const highlight = (rgb, topFromPageTop) => {
    fnArray.push(OPS.save, OPS.transform, OPS.setFillRGBColor, OPS.constructPath, OPS.fill, OPS.restore);
    argsArray.push(null, [0.75, 0, 0, 0.75, 72, topFromPageTop], rgb, [[OPS.rectangle], [0, 0, 600, 18.4], [0, 0, 600, 18.4]], null, null);
  };
  highlight(BLUE, 100); // covers baseline y ≈ 792 - 100 - 11 = 681
  highlight(YELLOW, 140); // ≈ 641
  highlight([255, 255, 255], 180); // white page background is ignored
  const fills = extractPdfFillRects({ fnArray, argsArray }, OPS);
  assert.deepEqual(fills.map((f) => f.color), ['6d9eeb', 'f1c232']);

  const items = [
    ...pdfLine('Bibliography', 72, 720, 80, TITLE),
    ...pdfLine(LASSOTA.slice(0, 90), 72, 681, 440),
    ...pdfLine(STRAW.slice(0, 90), 72, 641, 440),
  ];
  const paras = buildPdfParagraphs([{ items, fills }]);
  assert.equal(paras.find((p) => p.text.startsWith('Lassota')).highlightColor, '6d9eeb');
  assert.equal(paras.find((p) => p.text.startsWith('Straw')).highlightColor, 'f1c232');
});

test('A source cited with the wrong year still counts toward the source minimum (the mismatch is deducted once)', () => {
  const SACCONE = 'Saccone, G., Buonomo, G., Locci, M. 2026. Exercise in pregnancy and risk of postpartum depression: a randomised controlled trial. BJOG 133: 211–217. https://doi.org/10.1111/1471-0528.70010';
  const { l2, baseline } = analyzePaper(
    ['Scores fell in the intervention arm (Saccone et al., 2025). A second trial found the same (Hwang et al., 2024).'],
    [HWANG, SACCONE],
  );
  assert.deepEqual(l2.crossCheck.unusedReferences.map((r) => r.firstAuthorLast), ['Saccone']);
  const b = baseline();
  assert.equal(b.sourceCounts.eligiblePeerReviewed, 2, 'Saccone is cited, just with the wrong year');
  const missing = b.errorsByCategory.missing_duplicate_unused_refs;
  assert.equal(missing.reduce((s, e) => s + e.deduction, 0), 1.5);
  assert.match(missing.find((e) => e.deduction > 0).explanation, /year mismatch/);
});

test('Section summaries: needs-work lines are grouped with an example; good lines name what is there', () => {
  const { baseline } = analyzePaper(
    [
      'Fathers with healthier habits had children with lower risk of heart defects. (Atieh et al) The effect was modest.',
      'Diet before conception shaped later outcomes. (Jahan-Milhan et al) Other factors also matter.',
      'Education programs improved preparation for parenthood. (Abbasi et al) More work is needed.',
    ],
    [RABIEI, ATIEH, JAHAN, SU],
  );
  const scores = baseline().rubricScores;
  const reason = (sec, cat) => scores.find((s) => s.sectionId === sec).deductionReasons.find((r) => r.category === cat);
  assert.equal(
    reason('body', 'In-text citations').explanation,
    "6 errors: no year ×3 · after the sentence's period ×3; repeats count once. e.g., (Atieh et al) → (Atieh et al., 2024)",
  );
  assert.equal(reason('body', 'In-text citations').points, 2, 'Two repeated mistakes, -1 each');
  assert.equal(
    reason('bibliography', 'Unused / missing / duplicate refs').explanation,
    '"Jahan-Milhan" in text vs. "Jahan-Mihan" listed · never cited: Su (2019).',
  );
  const bibGood = scores.find((s) => s.sectionId === 'bibliography').strengths;
  assert.ok(!bibGood.some((g) => /Every entry in Pechenik format/.test(g)), 'No praise for formatting that has errors');
});

test('Bibliography: a mistake repeated across entries counts once (-1); a one-off mistake is -0.5', () => {
  // Same DOI mistake ("doi: 10…" instead of a https://doi.org link) on all three entries, plus one Title Case title
  const asBareDoi = (entry) => entry.replace('https://doi.org/', 'doi: ');
  const { l2, baseline } = analyzePaper(
    ['Responses differ (Gao et al., 2025; Mustieles et al., 2023). Morozova et al. (2024) found changes in gene expression.'],
    [
      asBareDoi(GAO).replace('Pubertal low dose exposure to benzophenone-3 alters murine mammary stem cell functions', 'Pubertal Low Dose Exposure to Benzophenone-3 Alters Murine Mammary Stem Cell Functions'),
      asBareDoi(MOROZOVA),
      asBareDoi(MUSTIELES),
    ],
  );
  const doiErrors = l2.referenceListErrors.filter((e) => /active URL/.test(e.message));
  assert.equal(doiErrors.length, 3);

  const b = baseline();
  const rows = b.errorsByCategory.pechenik_bibliography;
  const doiRows = rows.filter((e) => /active URL/.test(e.explanation));
  assert.deepEqual(doiRows.map((e) => e.deduction), [1, 0, 0], 'Charged once, on the first entry');
  assert.match(doiRows[0].explanation, /Same mistake 3 times; counted once/);
  assert.equal(rows.find((e) => /Title Case/.test(e.explanation)).deduction, 0.5);

  const bibReason = b.rubricScores
    .find((s) => s.sectionId === 'bibliography')
    .deductionReasons.find((r) => r.category === 'Pechenik formatting');
  assert.equal(bibReason.points, 1.5);
  assert.equal(
    bibReason.explanation,
    '4 errors: DOI not a https://doi.org link ×3 · title in Title Case; repeats count once.',
  );
});

// Made-up entries for the bibliography layout tests below
const ADAMS = 'Adams, R. 2023. Fungal diversity in urban soils: a systematic review. Soil Biol. Biochem. 70: 101800. https://doi.org/10.1016/j.soilbio.2023.000001';
const BAKER = 'Baker, T.J., Cruz, M. 2025. Runoff and root colonization in community gardens. Sci. Rep. 15: 2201. https://doi.org/10.1038/s41598-025-00002-2';
const LEE_NO_PERIODS = 'Lee, JH., Park, S. 2024. Seasonal shifts in soil enzyme activity. Sci. Rep. 14(1): 3301. https://doi.org/10.1038/s41598-024-00003-3';
const NG = 'Ng, K. 2026. Mycorrhizal networks in managed landscapes: a narrative review. Front. Microbiol. 17: 4401. https://doi.org/10.3389/fmicb.2026.00004';

test('Bibliography: a color legend, initials without periods, and a "times cited" list are read correctly', () => {
  const body = ['Fungal diversity falls in compacted soil (Adams, 2023). Runoff reduces root colonization (Baker and Cruz, 2025).', 'Enzyme activity peaks in spring (Lee and Park, 2024). Networks persist under mowing (Ng, 2026).'];
  const bib = [
    '(Research articles highlighted in green, review articles in orange)',
    { text: ADAMS, highlightColor: 'f9cb9c' },
    { text: BAKER, highlightColor: 'b6d7a8' },
    { text: LEE_NO_PERIODS, highlightColor: 'b6d7a8' },
    { text: NG, highlightColor: 'f9cb9c' },
    'Number of times each source was cited:',
    'Adams (2023): 1',
    'Baker and Cruz (2025): 1',
    'Lee et al. (2024): 1',
    'Ng (2026): 1',
  ];
  const { l2 } = analyzePaper(body, bib);
  assert.deepEqual(
    l2.references.map((r) => `${r.firstAuthorLast} ${r.year} ${r.declaredType}`),
    ['Adams 2023 review', 'Baker 2025 primary', 'Lee 2024 primary', 'Ng 2026 review'],
    'The legend is not part of the first entry, "Lee, JH." starts its own entry, the count list is not part of the last entry, and the legend says which color is which',
  );
  assert.equal(l2.hasExplicitTypeDistinction, true);
  assert.deepEqual(l2.crossCheck.unusedReferences, []);
  assert.deepEqual(l2.crossCheck.orphanCitations, []);

  // Word's named highlight colors work with the legend too
  const named = analyzePaper(body, bib.map((p) => (typeof p === 'string' ? p : { ...p, highlightColor: p.highlightColor === 'b6d7a8' ? 'green' : 'darkYellow' })));
  assert.deepEqual(named.l2.references.map((r) => r.declaredType), ['review', 'primary', 'primary', 'review']);
});

test('Bibliography: one entry out of alphabetical order is a single error (-0.5)', () => {
  const { l2, baseline } = analyzePaper(
    ['Fungal diversity falls in compacted soil (Adams, 2023). Runoff reduces root colonization (Baker and Cruz, 2025). Networks persist under mowing (Ng, 2026).'],
    ['Primary Research Articles', BAKER, 'Review Articles', NG, ADAMS],
  );
  const alpha = l2.referenceListErrors.filter((e) => /Not alphabetized/.test(e.message));
  assert.equal(alpha.length, 1);
  assert.equal(baseline().errorsByCategory.pechenik_bibliography.find((e) => /Not alphabetized/.test(e.explanation)).deduction, 0.5);
});

test('Quotes: a scientific quote is credited to the citation that follows it, not an earlier one', () => {
  const paras = [
    {
      index: 0,
      text: 'Tilling lowers fungal counts (Ortiz, 2022). Garden soils show “steady gains in nitrogen cycling over three seasons,” which supports leaving roots in place (Reyes et al., 2024).',
    },
  ];
  const { scientificQuotes } = scanDirectQuotations(paras, { 0: 'body' });
  assert.deepEqual(scientificQuotes.map((q) => q.associatedSource), ['Reyes et al., 2024']);
});

test('PDFs: a Turnitin similarity report or a PDF of page pictures gets a clear message instead of a grade', async () => {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  assert.equal(pageHasImage({ fnArray: [OPS.save, OPS.paintImageXObject, OPS.restore] }, OPS), true);
  assert.equal(pageHasImage({ fnArray: [OPS.beginText, OPS.showText, OPS.endText] }, OPS), false);

  // Cover page with submission details, ten pages that are pictures (a few match numbers as text), originality report
  const pictures = Array.from({ length: 10 }, (_, i) => ({ hasImage: true, textChars: i % 3 }));
  const report = [{ hasImage: false, textChars: 185 }, ...pictures, { hasImage: false, textChars: 1000 }, { hasImage: false, textChars: 250 }];
  const reportText = 'Paper title by Sam Park Submission date: 1-Dec-2026 Submission ID: 1234567 Word count: 2400 … ORIGINALITY REPORT 12% SIMILARITY INDEX PRIMARY SOURCES';
  const turnitin = unreadablePdfMessage({ fileName: 'report.pdf', pages: report, text: reportText });
  assert.match(turnitin, /Turnitin similarity report/);
  assert.match(turnitin, /pages are pictures/);
  assert.match(turnitin, /originally submitted/);

  // A scanned paper with no text layer
  assert.match(unreadablePdfMessage({ fileName: 'scan.pdf', pages: pictures, text: '' }), /pages saved as pictures/);

  // A normal paper, and one with a single figure page, are read as usual
  const textPages = Array.from({ length: 10 }, () => ({ hasImage: false, textChars: 1700 }));
  assert.equal(unreadablePdfMessage({ fileName: 'paper.pdf', pages: textPages, text: 'Abstract …' }), null);
  assert.equal(
    unreadablePdfMessage({ fileName: 'paper.pdf', pages: [...textPages, { hasImage: true, textChars: 40 }], text: 'Abstract …' }),
    null,
  );
});
