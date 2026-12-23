/**
 * Regression & verification tests for the locked BIOS 200 class grading standard:
 * - Deterministic rules, deductions, caps, waivers, and anti-double-penalty guarantees
 * - Parser & regex fixes (fused subheadings, resilient lead surname, no-space post-period citations, jammed DOIs)
 * - Layer 4 Gemini Deep Grade prompt rules & non-truncation
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_CONFIG } from '../src/data/rubric.js';
import { planPdfPages } from '../src/utils/documentParser.js';
import { runLayer1Analysis } from '../src/utils/complianceAndForensics.js';
import { runLayer2Analysis } from '../src/utils/pechenikLinter.js';
import { runWritingConsistencyAnalysis } from '../src/utils/writingConsistency.js';
import { VERIFICATION_STATUS, classifyVerificationResult } from '../src/utils/sourceVerifier.js';
import { runStylometryAnalysis } from '../src/utils/stylometry.js';
import {
  computeDeterministicBaseline,
  buildGeminiGradingPrompt,
} from '../src/utils/geminiGrader.js';

function runFullPipeline(paragraphs, { verifications = {}, config = DEFAULT_CONFIG, paragraphMeta = null } = {}) {
  const meta =
    paragraphMeta ||
    paragraphs.map((p) =>
      typeof p === 'string'
        ? { text: p, isHeading: false, highlightColor: null, italicSpans: null, hasHangingIndent: true }
        : { isHeading: false, highlightColor: null, italicSpans: null, hasHangingIndent: true, ...p },
    );
  const paper = {
    fileName: 'student_review.docx',
    fileType: 'docx',
    studentName: 'Alex Rivera',
    paperTitle: 'Microbial Ecology and Host Signaling',
    rawText: meta.map((p) => p.text).join('\n\n'),
    paragraphMeta: meta,
    metadata: { fileType: 'docx' },
  };
  const l1 = runLayer1Analysis(paper, config);
  const l2 = runLayer2Analysis(l1, config);
  const wc = runWritingConsistencyAnalysis(l1, l2, config);
  const stylo = runStylometryAnalysis(l1, l2, verifications, wc);
  const baseline = computeDeterministicBaseline(paper, l1, l2, verifications, stylo, config, wc);
  return { paper, l1, l2, wc, stylo, baseline };
}

const VALID_REF = (last, year, journal = 'Sci. Rep.', title = 'Microbial metabolism shapes cellular pathways', doiSuffix = '001') =>
  `${last}, A.B., and Lee, C.D. ${year}. ${title}. ${journal} 14(2): 100-110. https://doi.org/10.1038/s41598-${year}-${doiSuffix}`;

test('1. Default minPrimary is 5 and Primary vs. Review distinction (Bib 6c) is waived (0 pts tip)', () => {
  assert.equal(DEFAULT_CONFIG.minPrimary, 5);

  const { l2, baseline } = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Microbial signaling affects immune outcomes in recent studies (Adams and Lee, 2023; Baker and Lee, 2024).',
    { text: 'Introduction', isHeading: true },
    'Recent work investigates cellular pathways (Adams and Lee, 2023; Baker and Lee, 2024).',
    { text: 'Theme 1: Cellular Mechanisms', isHeading: true },
    'Findings indicate metabolic shifts across models (Adams and Lee, 2023).',
    { text: 'Discussion', isHeading: true },
    'Limitations include short observation windows and small cohort sizes.',
    { text: 'Faith and Science Integration', isHeading: true },
    'Psalm 139:14 calls believers to humility and thoughtful stewardship in future scientific vocations.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Metabolic signaling in immune cells', '001'),
    VALID_REF('Baker', 2024, 'Sci. Rep.', 'Review of cellular signaling pathways', '002'),
  ]);

  assert.equal(l2.hasExplicitTypeDistinction, false);
  const artRow = baseline.deductionSummary.find((r) => r.id === 'article_type_distinction');
  assert.equal(artRow.points, 0, 'Primary vs. review distinction must deduct 0 pts (waived tip)');
  assert.match(artRow.explanation, /waived/i);
  const bibSec = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  assert.ok(!bibSec.deductionReasons.some((r) => /Primary vs\. review/i.test(r.category)));
});

test('2. Alphabetization & hanging indents live in Bibliography 6c (-3.0 Developing band, separate from 6b)', () => {
  // Missing hanging indents AND misalphabetized (Zeta before Alpha)
  const { l2, baseline } = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Overview of pathways (Alpha and Lee, 2023; Zeta and Lee, 2024).',
    { text: 'Introduction', isHeading: true },
    'Background context (Alpha and Lee, 2023).',
    { text: 'Theme 1: Signaling', isHeading: true },
    'Primary evidence (Zeta and Lee, 2024).',
    { text: 'Discussion', isHeading: true },
    'Limitations and future research directions.',
    { text: 'Faith and Science Integration', isHeading: true },
    'Genesis 2:15 inspires careful stewardship in clinical service.',
    { text: 'Bibliography', isHeading: true },
    { text: VALID_REF('Zeta', 2024, 'Sci. Rep.', 'Cellular signaling in models', '010'), hasHangingIndent: false },
    { text: VALID_REF('Alpha', 2023, 'Sci. Rep.', 'Metabolic pathways in tissues', '011'), hasHangingIndent: false },
  ]);

  assert.equal(l2.hasMissingHangingIndents, true);
  assert.equal(l2.hasAlphabetizationErrors, true);

  const bib6b = baseline.deductionSummary.find((r) => r.id === 'pechenik_bibliography');
  const bib6c = baseline.deductionSummary.find((r) => r.id === 'bib_mechanics');
  assert.equal(bib6b.points, 0, 'Hanging indents & alphabetization must NOT be charged under Bib 6b');
  assert.equal(bib6c.points, 3, 'Missing hanging indents / misalphabetization = -3.0 (Developing band) in Bib 6c');

  const bibSec = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  const mechReason = bibSec.deductionReasons.find((r) => /6c/i.test(r.category));
  assert.ok(mechReason);
  assert.equal(mechReason.points, 3);
});

test('3. Scientific direct quotes: -0.5 for 1 source, -1.0 flat for 2+ sources, -2.0 for block quote; Biblical quotes exempt', () => {
  // Case A: 1 quoted scientific source -> -0.5
  const oneSource = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Summary text.',
    { text: 'Body', isHeading: true },
    'Researchers observed that "microbial acetate alters immune signaling across brain regions" (Adams and Lee, 2023). They also noted that "acetate regulates microglial maturation in germ-free mice" (Adams and Lee, 2023).',
    { text: 'Faith and Science Integration', isHeading: true },
    'In Psalm 139:14 (ESV), David writes, "I praise you, for I am fearfully and wonderfully made."',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  assert.equal(oneSource.l1.quotes.permittedBiblicalQuotes.length, 1);
  assert.equal(oneSource.baseline.deductionSummary.find((r) => r.id === 'scientific_quotations').points, 0.5);

  // Case B: 3 distinct quoted scientific sources -> -1.0 flat
  const multiSource = runFullPipeline([
    { text: 'Body', isHeading: true },
    'First, "microbial acetate alters immune signaling across brain regions" (Adams and Lee, 2023). Second, "dietary fiber shifts inflammatory cytokines in cultured glia" (Baker and Lee, 2024). Third, "butyrate modifies histone acetylation across neural tissues" (Clark and Lee, 2025).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Title one', '001'),
    VALID_REF('Baker', 2024, 'Sci. Rep.', 'Title two', '002'),
    VALID_REF('Clark', 2025, 'Sci. Rep.', 'Title three', '003'),
  ]);
  assert.equal(multiSource.baseline.deductionSummary.find((r) => r.id === 'scientific_quotations').points, 1);

  // Case C: Extended/disruptive block quote (>= 40 words) -> -2.0
  const longBlock =
    'This extended verbatim passage describes how intestinal bacterial fermentation generates short-chain fatty acids that cross the blood-brain barrier and directly reshape mitochondrial respiration, cytokine production, synaptic pruning, and cellular maturation across both developing and adult mammalian central nervous system tissue in controlled rodent experiments.';
  const blockCase = runFullPipeline([
    { text: 'Body', isHeading: true },
    `The authors wrote, "${longBlock}" (Adams and Lee, 2023).`,
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  assert.equal(blockCase.baseline.deductionSummary.find((r) => r.id === 'scientific_quotations').points, 2);
});

test('4. "prove" / "proved" / "proven" rule: -0.5 for 1x, -1.0 flat paper-wide cap for 2+x; excludes Scripture & improve/approved', () => {
  // Safe words + Scripture quote containing "prove" -> 0 pts
  const safe = runFullPipeline([
    { text: 'Introduction', isHeading: true },
    'Approved interventions may improve metabolic resilience and support recovery.',
    { text: 'Faith and Science Integration', isHeading: true },
    'In Malachi 3:10 (KJV), Scripture states, "prove me now herewith, saith the Lord of hosts, if I will not open you the windows of heaven."',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Proven mechanisms in cellular biology', '001'),
  ]);
  assert.equal(safe.wc.proveFindings.length, 0);
  assert.equal(safe.baseline.deductionSummary.find((r) => r.id === 'scientific_accuracy').points, 0);

  // 1 occurrence -> -0.5
  const single = runFullPipeline([
    { text: 'Body', isHeading: true },
    'These experimental outcomes prove that dietary fiber lowers inflammation (Adams and Lee, 2023).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  assert.equal(single.wc.proveFindings.length, 1);
  assert.equal(single.baseline.deductionSummary.find((r) => r.id === 'scientific_accuracy').points, 0.5);

  // 3 occurrences across 3 different sections -> -1.0 flat single paper-wide cap (NO double-deduction!)
  const multi = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Recent studies prove that microbial metabolites alter signaling.',
    { text: 'Body', isHeading: true },
    'Adams and Lee (2023) proved that acetate changes immune activity.',
    { text: 'Discussion', isHeading: true },
    'Together these trials have proven a direct causal link.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  assert.equal(multi.wc.proveFindings.length, 3);
  assert.equal(multi.baseline.deductionSummary.find((r) => r.id === 'scientific_accuracy').points, 1);
  const proveSectionReasons = multi.baseline.rubricScores.flatMap((s) =>
    s.deductionReasons.filter((r) => /prove/i.test(r.category)),
  );
  assert.equal(proveSectionReasons.length, 1, 'Must never double-deduct "prove" across multiple rubric sections');
  assert.equal(proveSectionReasons[0].points, 1);
});

test('5. Acronyms: earlier full term without "(ACRONYM)" + later bare acronym deducts -0.5; defined-but-unused is 0 pts; Abstract->Intro nuance', () => {
  const { wc, baseline } = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Blood-brain barrier (BBB) integrity and HPA signaling are summarized here as background context.',
    { text: 'Introduction', isHeading: true },
    'Stress signals travel along the hypothalamic-pituitary-adrenal (HPA) axis and shape immune outcomes (Adams and Lee, 2023).',
    { text: 'Body', isHeading: true },
    'Clinical studies examine how polycystic ovarian syndrome alters endocrine signaling and HPA activity (Adams and Lee, 2023).',
    { text: 'Faith and Science Integration', isHeading: true },
    'Caring for women living with PCOS motivates compassionate clinical stewardship.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);

  assert.ok(
    wc.acronymErrors.some((e) => e.original === 'PCOS' && e.deduction === 0.5),
    'Bare PCOS after earlier "polycystic ovarian syndrome" without "(PCOS)" must deduct -0.5',
  );
  assert.ok(
    !wc.acronymErrors.some((e) => /BBB/.test(e.original)),
    'Defined-but-unused acronym (BBB) must NOT be penalized',
  );
  assert.ok(
    !wc.acronymErrors.some((e) => /HPA/.test(e.original)),
    'HPA used in Abstract and defined in Introduction must NOT be penalized (0 pts)',
  );
  assert.equal(baseline.deductionSummary.find((r) => r.id === 'acronyms').points, 0.5);

  // Undefined entering Body (only defined in Discussion) MUST deduct -0.5
  const lateDef = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'HPA signaling is summarized here.',
    { text: 'Body', isHeading: true },
    'HPA signaling shifted across cohorts (Adams and Lee, 2023).',
    { text: 'Discussion', isHeading: true },
    'The hypothalamic-pituitary-adrenal (HPA) axis merits further study.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  assert.equal(lateDef.baseline.deductionSummary.find((r) => r.id === 'acronyms').points, 0.5);
});

test('6. Year mismatches: -0.5 isolated / -1.0 systemic under Body Citation Mechanics; anti-double-penalty enforced', () => {
  // Isolated year mismatch (1 pair)
  const isolated = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Fiber shifted inflammation (Adams and Lee, 2022). Signaling also changed (Baker and Lee, 2024).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Title one', '001'),
    VALID_REF('Baker', 2024, 'Sci. Rep.', 'Title two', '002'),
  ]);
  assert.equal(isolated.baseline.sourceCounts.eligiblePeerReviewed, 2, 'Year-mismatched source MUST still count toward 10-source minimum');
  assert.equal(isolated.baseline.deductionSummary.find((r) => r.id === 'unused_missing_refs').points, 0, 'Must NOT be charged as unused or missing ref');
  assert.equal(isolated.baseline.deductionSummary.find((r) => r.id === 'pechenik_intext').points, 0.5);
  const bodySecIso = isolated.baseline.rubricScores.find((s) => s.sectionId === 'body');
  assert.ok(bodySecIso.deductionReasons.some((r) => /year mismatch/i.test(r.category) && r.points === 0.5));

  // Systemic year mismatch (2 pairs) -> -1.0 flat under Body
  const systemic = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Fiber shifted inflammation (Adams and Lee, 2022). Signaling also changed (Baker and Lee, 2023).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Title one', '001'),
    VALID_REF('Baker', 2024, 'Sci. Rep.', 'Title two', '002'),
  ]);
  assert.equal(systemic.baseline.sourceCounts.eligiblePeerReviewed, 2);
  assert.equal(systemic.baseline.deductionSummary.find((r) => r.id === 'unused_missing_refs').points, 0);
  assert.equal(systemic.baseline.deductionSummary.find((r) => r.id === 'pechenik_intext').points, 1);
});

test('7. Source authenticity (-2.0 fabricated) and borderline >10-yr recency (0 pts tip, still counted toward 10-source minimum)', () => {
  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - DEFAULT_CONFIG.recencyYears;
  const borderlineYear = cutoffYear - 1; // 1 year past cutoff -> 0 pts tip & still counted!
  const clearlyOldYear = cutoffYear - 4; // clearly old -> -1.0 & NOT counted

  const refBorderline = VALID_REF('Adams', borderlineYear, 'Sci. Rep.', 'Borderline study', '001');
  const refOld = VALID_REF('Baker', clearlyOldYear, 'Sci. Rep.', 'Very old study', '002');
  const refFab = VALID_REF('Clark', currentYear - 1, 'Sci. Rep.', 'Fabricated study', '999');

  const baseRun = runFullPipeline([
    { text: 'Body', isHeading: true },
    `Studies examined signaling (Adams and Lee, ${borderlineYear}; Baker and Lee, ${clearlyOldYear}; Clark and Lee, ${currentYear - 1}).`,
    { text: 'Bibliography', isHeading: true },
    refBorderline,
    refOld,
    refFab,
  ]);
  const [r1, r2, r3] = baseRun.l2.references;
  const verifications = {
    [r1.id]: classifyVerificationResult(
      r1,
      {
        doiRecord: {
          sourceApi: 'CrossRef',
          title: r1.title,
          authors: [{ family: 'Adams' }],
          firstAuthorFamily: 'Adams',
          year: borderlineYear,
          journal: 'Sci. Rep.',
          volume: '14',
          pages: '100-110',
          isPeerReviewed: true,
          inferredArticleKind: 'primary',
        },
      },
      DEFAULT_CONFIG.recencyYears,
      currentYear,
    ),
    [r2.id]: classifyVerificationResult(
      r2,
      {
        doiRecord: {
          sourceApi: 'CrossRef',
          title: r2.title,
          authors: [{ family: 'Baker' }],
          firstAuthorFamily: 'Baker',
          year: clearlyOldYear,
          journal: 'Sci. Rep.',
          volume: '14',
          pages: '100-110',
          isPeerReviewed: true,
          inferredArticleKind: 'primary',
        },
      },
      DEFAULT_CONFIG.recencyYears,
      currentYear,
    ),
    [r3.id]: classifyVerificationResult(
      r3,
      { doiRecord: null, searchRecord: null, doiNotFound: true, apiErrors: [] },
      DEFAULT_CONFIG.recencyYears,
      currentYear,
    ),
  };

  assert.equal(verifications[r1.id].isBorderlineRecency, true);
  assert.equal(verifications[r2.id].isBorderlineRecency, false);
  assert.equal(verifications[r3.id].status, VERIFICATION_STATUS.FABRICATED);

  const verifiedRun = runFullPipeline(
    [
      { text: 'Body', isHeading: true },
      `Studies examined signaling (Adams and Lee, ${borderlineYear}; Baker and Lee, ${clearlyOldYear}; Clark and Lee, ${currentYear - 1}).`,
      { text: 'Bibliography', isHeading: true },
      refBorderline,
      refOld,
      refFab,
    ],
    { verifications },
  );

  assert.equal(verifiedRun.baseline.sourceCounts.eligiblePeerReviewed, 1, 'Borderline >10-yr source MUST still count toward 10-source minimum');
  assert.equal(verifiedRun.baseline.sourceCounts.borderlineOutOfDate, 1);
  assert.equal(verifiedRun.baseline.sourceCounts.outOfDate, 1);
  // Fabricated (-2.0) + clearly old (-1.0) = -3.0; borderline = 0 pts!
  assert.equal(verifiedRun.baseline.deductionSummary.find((r) => r.id === 'reference_authenticity').points, 3);
});

test('8. Bibliography 6b: authors separated by commas only (no "and" required), waives consistent full journal names, flags capitalized species epithets', () => {
  // Consistent full multi-word journals + proper "and" -> 0 pts!
  const consistentFull = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Microbial dynamics were examined (Adams and Lee, 2023; Baker and Lee, 2024).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Cell Metabolism', 'Metabolic effects of acetate in mice', '001'),
    VALID_REF('Baker', 2024, 'Nature Neuroscience', 'Microglial plasticity in health and disease', '002'),
  ]);
  assert.equal(
    consistentFull.baseline.deductionSummary.find((r) => r.id === 'pechenik_bibliography').points,
    0,
    'Consistent full multi-word journal titles must be waived (0 pts)',
  );

  // Comma-only author list is correct Pechenik; the capitalized species epithet (Vibrio Harveyi) is flagged
  const flawedBib = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Quorum sensing in Vibrio Harveyi was examined (Adams and Lee, 2023).',
    { text: 'Bibliography', isHeading: true },
    'Adams, A.B., Lee, C.D. 2023. Quorum sensing pathways in Vibrio Harveyi biofilms. Sci. Rep. 14(2): 100-110. https://doi.org/10.1038/s41598-2023-001',
  ]);
  assert.ok(!flawedBib.l2.references[0].errors.some((e) => /Missing "and" before the final author/i.test(e)));
  assert.ok(flawedBib.l2.references[0].errors.some((e) => /Species epithet capitalized in "Vibrio Harveyi"/i.test(e)));
  assert.ok(flawedBib.l2.bioNamingErrors.some((e) => e.rule === 'capitalized_species_epithet' && e.term === 'Vibrio Harveyi'));
  // Bib 6b: capitalized species epithet (-0.5); writing consistency binomial (-0.5)
  assert.equal(flawedBib.baseline.deductionSummary.find((r) => r.id === 'pechenik_bibliography').points, 0.5);
  assert.equal(flawedBib.baseline.deductionSummary.find((r) => r.id === 'writing_consistency').points, 0.5);
});

test('9. Waived style/polish deductions (0 pts tips) vs. kept deductions (-0.5 misspelled author, -1.5 duplicated paragraph)', () => {
  const repeatedBlock =
    'Structured dietary fiber interventions alter short-chain fatty acid production and modulate microglial inflammatory signaling across multiple experimental rodent models of neuroinflammation and metabolic dysfunction';
  const { baseline } = runFullPipeline([
    { text: 'Introduction', isHeading: true },
    'Patients showed inflamation and were characterised as non-pharmacological responders; other nonpharmacological cohorts characterized in the 3rd month and third week had don\'t and don’t apostrophes. The House Mouse was studied in the the lab (Abrirami et al., 2023).',
    { text: 'Theme 1: Mechanisms', isHeading: true },
    `${repeatedBlock} (Abhirami et al., 2023).`,
    { text: 'Discussion', isHeading: true },
    `${repeatedBlock} (Abhirami et al., 2023).`,
    { text: 'Bibliography', isHeading: true },
    'Abhirami, R., Patel, K., and Lee, C.D. 2023. Fiber interventions in rodent models. Sci. Rep. 14(2):100-110. https://doi.org/10.1038/s41598-2023-001',
  ]);

  // Misspelled author surname ("Abrirami" -> "Abhirami") = -0.5; prose typo "inflamation" & "the the" = 0 pts!
  assert.equal(baseline.deductionSummary.find((r) => r.id === 'spelling_typos').points, 0.5);
  // Duplicated paragraph = -1.5; US/UK, hyphenation, apostrophes, ordinals, House Mouse = 0 pts!
  assert.equal(baseline.deductionSummary.find((r) => r.id === 'writing_consistency').points, 1.5);
  // Colon spacing "14(2):100-110" and clumped citations = 0 pts!
  assert.equal(baseline.deductionSummary.find((r) => r.id === 'pechenik_bibliography').points, 0);
  assert.equal(baseline.deductionSummary.find((r) => r.id === 'pechenik_intext').points, 0);
});

test('10. Parser bug fixes: fused subheadings, resilient lead surname (Davio/Gandhi), no-space post-period citation, jammed DOIs', () => {
  const { l2, baseline } = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Microbial pathways interact with immune systems.(Gandhi et al. 2021) Additional cohorts reported similar outcomes (Davio et al., 2023; Khan et al., 2024).',
    { text: 'Bibliography', isHeading: true },
    'Research Papers Davio, C., Pereira A., and Nezzi, L. 2023. Gut metabolite profiles in cohorts. Nutrients 13:105.10.3390/nu13010105',
    'Gandhi. K., Khan. S., and Patrikar, K. 2021. Immune interactions across host systems. Science.10.1016/j.scitotenv.2021.154000',
    'Review Papers Khan, S., Patel, M., and Lee, C.D. 2024. Review of host microbial pathways. Annu. Rev. Microbiol. 78(1): 45-62. https://doi.org/10.1146/annurev-micro-2024-001',
  ]);

  // 1. Subheadings stripped cleanly; author #1 is Davio (NOT "Research Papers Davio" or "Pereira") and Gandhi (NOT "Patrikar")
  assert.deepEqual(
    l2.references.map((r) => r.firstAuthorLast),
    ['Davio', 'Gandhi', 'Khan'],
  );
  assert.deepEqual(
    l2.references.map((r) => r.declaredType),
    ['primary', 'primary', 'review'],
  );

  // 2. Zero cascading false unused/orphan/alphabetization errors!
  assert.equal(l2.crossCheck.trulyUnusedReferences.length, 0);
  assert.equal(l2.crossCheck.trulyOrphanCitations.length, 0);
  assert.equal(l2.hasAlphabetizationErrors, false);

  // 3. No-space post-period citation "systems.(Gandhi et al. 2021)" caught!
  assert.ok(l2.inTextErrors.some((e) => e.rule === 'citation_after_period'));

  // 4. Jammed DOIs parsed as bare DOIs with missing space (NOT falsely flagged as "Missing DOI" or "Missing volume/pages" on 13:105)
  const davio = l2.references[0];
  const gandhi = l2.references[1];
  assert.equal(davio.doi, '10.3390/nu13010105');
  assert.equal(davio.volume, '13');
  assert.equal(davio.pages, '105');
  assert.ok(davio.errors.some((e) => /Missing space before bare DOI/i.test(e)));
  assert.ok(!davio.errors.some((e) => /Missing DOI/i.test(e)));
  assert.ok(!davio.errors.some((e) => /Missing volume/i.test(e)));

  assert.equal(gandhi.doi, '10.1016/j.scitotenv.2021.154000');
  assert.ok(gandhi.errors.some((e) => /Missing space before bare DOI/i.test(e)));
  assert.ok(!gandhi.errors.some((e) => /Missing DOI/i.test(e)));

  assert.equal(baseline.sourceCounts.eligiblePeerReviewed, 3);
});

test('11. Layer 4 Gemini Deep Grade prompt includes all locked rules and does not truncate 35,000-char papers', () => {
  const longBody = 'Microbial metabolism modulates microglial signaling across experimental models (Adams and Lee, 2023). '.repeat(400);
  const { paper, l1, l2, wc, stylo } = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Summary of microbial signaling.',
    { text: 'Body', isHeading: true },
    `${longBody} UNIQUE_TAIL_MARKER_35K.`,
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);

  const prompt = buildGeminiGradingPrompt(paper, l1, l2, {}, stylo, DEFAULT_CONFIG, wc);
  assert.ok(prompt.includes('clear, evident, zero-pushback errors'), 'Includes grading philosophy');
  assert.ok(prompt.includes('0 pts depth penalty to review papers'), 'Includes review depth waiver');
  assert.ok(prompt.includes('ONLY at least 2 primary research articles per body theme (4 total)'), 'Includes 2-primary-per-theme depth cap');
  assert.ok(prompt.includes('Extrapolating from a source\'s Introduction/Background is allowed'), 'Includes Intro extrapolation rule');
  assert.ok(prompt.includes('10-Word Floor') && prompt.includes('10–14 consecutive non-technical words') && prompt.includes('15+ consecutive non-technical words'), 'Includes 10-word copying floor');
  assert.ok(prompt.includes('formal literary-genre or historical-context commentary') && prompt.includes('personal/vocational calling'), 'Includes Faith & Science genre waiver + vocation check');
  assert.ok(prompt.includes('ALWAYS spell out "Paragraph" / "Paragraphs" (NEVER abbreviate as "Para")'), 'Includes Paragraph formatting rule');
  assert.ok(prompt.includes('Context over raw %'), 'Includes Turnitin context-over-raw-% rule');
  assert.ok(prompt.includes('UNIQUE_TAIL_MARKER_35K'), 'Does not truncate papers longer than 28,000 characters');
});

test('12. Contextual Turnitin / word-similarity rule: exclusions, <10 = 0, 10–14 = -0.5, 15+ = -2.0, Context over raw %', () => {
  const realAbstract =
    'In a double-blind placebo-controlled randomized controlled trial with statistically significant differences across 95% confidence intervals for short-chain fatty acids crossing the blood-brain barrier, we observed that daily dietary fiber shifts gut signaling. Specifically, prolonged dietary deprivation rapidly reshaped cellular energy balance across developing brain regions during early maturation. Furthermore, seasonal shifts in community foraging habits strongly predicted winter survival across northern forest valleys when snow cover lingered past April.';

  const makeVerified = (refId) => ({
    [refId]: {
      refId,
      status: VERIFICATION_STATUS.VERIFIED,
      isPeerReviewed: true,
      isWithinRecency: true,
      abstract: realAbstract,
      inferredArticleKind: 'primary',
      verifiedRecord: { sourceApi: 'CrossRef', title: 'Test study', year: 2023, journal: 'Sci. Rep.' },
    },
  });

  // Case A: Only technical/statistical boilerplate + short (<10) overlap -> 0 pts!
  const techOnly = runFullPipeline(
    [
      { text: 'Body', isHeading: true },
      'In a double-blind placebo-controlled randomized controlled trial with statistically significant differences across 95% confidence intervals for short-chain fatty acids crossing the blood-brain barrier, outcomes were evaluated (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { verifications: makeVerified('ref-1') },
  );
  assert.equal(
    techOnly.baseline.deductionSummary.find((r) => r.id === 'academic_integrity').points,
    0,
    'Technical/statistical boilerplate with <10 non-technical words must be 0 pts',
  );

  // Case A2: 9 consecutive non-technical words (<10 floor) -> 0 pts!
  const nineWordRun = runFullPipeline(
    [
      { text: 'Introduction', isHeading: true },
      'Researchers showed that prolonged dietary deprivation rapidly reshaped cellular energy balance across tissues (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { verifications: makeVerified('ref-1') },
  );
  assert.equal(
    nineWordRun.baseline.deductionSummary.find((r) => r.id === 'academic_integrity').points,
    0,
    '9 consecutive non-technical words (<10 floor) must be 0 pts',
  );

  // Case B: 12 consecutive non-technical words (10–14 patchwriting band) -> -0.5
  const patchRun = runFullPipeline(
    [
      { text: 'Introduction', isHeading: true },
      'Researchers showed that prolonged dietary deprivation rapidly reshaped cellular energy balance across developing brain regions in the cohort (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { verifications: makeVerified('ref-1') },
  );
  assert.equal(
    patchRun.baseline.deductionSummary.find((r) => r.id === 'academic_integrity').points,
    0.5,
    '10–14 consecutive non-technical words (patchwriting) must deduct -0.5',
  );

  // Case C: 15+ consecutive non-technical words (verbatim copying) -> -2.0 (0/2 Voice & Originality)
  const verbatimRun = runFullPipeline(
    [
      { text: 'Introduction', isHeading: true },
      'Furthermore, seasonal shifts in community foraging habits strongly predicted winter survival across northern forest valleys when snow cover lingered past April (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { verifications: makeVerified('ref-1') },
  );
  assert.equal(
    verbatimRun.baseline.deductionSummary.find((r) => r.id === 'academic_integrity').points,
    2,
    '15+ consecutive non-technical words (verbatim copying) must deduct 0/2 (-2.0)',
  );

  // Case D: Anti-double-penalty — when the same 15+ word sentence is in quotes, charge ONLY under scientific_quotations, NOT again under academic_integrity!
  const quotedRun = runFullPipeline(
    [
      { text: 'Introduction', isHeading: true },
      'The authors wrote, "Furthermore, seasonal shifts in community foraging habits strongly predicted winter survival across northern forest valleys when snow cover lingered past April" (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { verifications: makeVerified('ref-1') },
  );
  assert.equal(quotedRun.baseline.deductionSummary.find((r) => r.id === 'scientific_quotations').points, 0.5);
  assert.equal(
    quotedRun.baseline.deductionSummary.find((r) => r.id === 'academic_integrity').points,
    0,
    'Already-flagged scientific quote must NOT be double-penalized as unquoted copying',
  );

  // Case E: Turnitin report raw similarity % is extracted as informational only (0 pts auto-penalty)
  const turnitinPlan = planPdfPages([
    { hasImage: false, textChars: 80, text: 'Paper by Sam Park Submission ID: 9876543 Word count: 2200' },
    { hasImage: true, textChars: 5, text: '1' },
    { hasImage: false, textChars: 120, text: 'ORIGINALITY REPORT 34% SIMILARITY INDEX 30% PUBLICATIONS' },
  ]);
  assert.equal(turnitinPlan.isTurnitinReport, true);
  assert.equal(turnitinPlan.turnitinSimilarityPct, 34);
  assert.deepEqual(turnitinPlan.paperPages, [1]);
});

test('13. In-text Pechenik nuances: systemic missing comma = -0.5 flat, et. Al / at. al slips caught, author mismatches capped at -1.0', () => {
  // Systemic missing comma before year across 3 citations -> -0.5 flat
  const commaRun = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Microbial metabolites shifted signaling (Adams and Lee 2023). Fiber increased diversity (Baker and Lee 2024). Cytokines declined (Clark and Lee 2025).',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Sci. Rep.', 'Title one', '001'),
    VALID_REF('Baker', 2024, 'Sci. Rep.', 'Title two', '002'),
    VALID_REF('Clark', 2025, 'Sci. Rep.', 'Title three', '003'),
  ]);
  assert.equal(
    commaRun.baseline.deductionSummary.find((r) => r.id === 'pechenik_intext').points,
    0.5,
    'Systemic missing comma before year must be capped at -0.5 flat',
  );

  // "et. Al" and "at. al" slips caught while still matching lead authors (zero cascading false unused/orphan)
  const etAlSlipRun = runFullPipeline([
    { text: 'Body', isHeading: true },
    'One cohort reported metabolic shifts (Adams et. Al, 2023). Another trial noted lower markers (Baker at. al, 2024).',
    { text: 'Bibliography', isHeading: true },
    'Adams, A.B., Patel, K., and Lee, C.D. 2023. Metabolic shifts in cohorts. Sci. Rep. 14(2): 100-110. https://doi.org/10.1038/s41598-2023-001',
    'Baker, C.D., Patel, K., and Lee, C.D. 2024. Inflammatory markers in cohorts. Sci. Rep. 15(2): 200-210. https://doi.org/10.1038/s41598-2024-002',
  ]);
  assert.ok(etAlSlipRun.l2.inTextErrors.some((e) => /Incorrect capitalization in "et al\."/i.test(e.message)));
  assert.ok(etAlSlipRun.l2.inTextErrors.some((e) => /Misspelled "et al\." as "at al\."/i.test(e.message)));
  assert.equal(etAlSlipRun.l2.crossCheck.trulyUnusedReferences.length, 0);
  assert.equal(etAlSlipRun.l2.crossCheck.trulyOrphanCitations.length, 0);
  assert.equal(etAlSlipRun.baseline.sourceCounts.eligiblePeerReviewed, 2);

  // 3 distinct misspelled author surnames -> capped cleanly at -1.0 flat systemic, all 3 still counted in eligiblePeerReviewed!
  const authorTypoRun = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Outcomes shifted (Abrirami et al., 2023; Hendrson et al., 2024; Morozva et al., 2025).',
    { text: 'Bibliography', isHeading: true },
    'Abhirami, R., Patel, K., and Lee, C.D. 2023. Study one. Sci. Rep. 14(2): 100-110. https://doi.org/10.1038/s41598-2023-001',
    'Henderson, R., Patel, K., and Lee, C.D. 2024. Study two. Sci. Rep. 15(2): 200-210. https://doi.org/10.1038/s41598-2024-002',
    'Morozova, E., Patel, K., and Lee, C.D. 2025. Study three. Sci. Rep. 16(2): 300-310. https://doi.org/10.1038/s41598-2025-003',
  ]);
  assert.equal(authorTypoRun.baseline.deductionSummary.find((r) => r.id === 'spelling_typos').points, 1);
  assert.equal(authorTypoRun.baseline.deductionSummary.find((r) => r.id === 'unused_missing_refs').points, 0);
  assert.equal(authorTypoRun.baseline.sourceCounts.eligiblePeerReviewed, 3);
});

test('14. Runtime grading standard config drives deterministic caps and waivers (not just prompt text)', async () => {
  const { LOCKED_GRADING_STANDARD, sanitizeParagraphTerms } = await import('../src/data/rubric.js');
  assert.equal(LOCKED_GRADING_STANDARD.totalPoints, 140);
  assert.equal(LOCKED_GRADING_STANDARD.defaults.minPrimary, 5);
  assert.equal(LOCKED_GRADING_STANDARD.originality.floorWords, 10);
  assert.equal(LOCKED_GRADING_STANDARD.waivers.primaryVsReviewTagging, true);

  // Overriding a waiver in runtime config immediately changes deterministic scoring (proves runtime wiring)
  const strictConfig = {
    ...DEFAULT_CONFIG,
    standard: {
      waivers: { primaryVsReviewTagging: false },
      scientificVoice: { proveSingleDeduction: 1.5 },
    },
  };
  const strictRun = runFullPipeline(
    [
      { text: 'Body', isHeading: true },
      'These findings prove the hypothesis (Adams and Lee, 2023).',
      { text: 'Bibliography', isHeading: true },
      VALID_REF('Adams', 2023),
    ],
    { config: strictConfig },
  );
  assert.equal(strictRun.baseline.deductionSummary.find((r) => r.id === 'article_type_distinction').points, 2);
  assert.equal(strictRun.baseline.deductionSummary.find((r) => r.id === 'scientific_accuracy').points, 1.5);

  // "prove" snippet/excerpt must never be undefined
  const proveRow = strictRun.baseline.errorsByCategory.scientific_accuracy[0];
  assert.ok(!proveRow.original.includes('undefined'), `Expected clean snippet, got: ${proveRow.original}`);
  assert.ok(strictRun.baseline.scientificAccuracyFindings[0].claimPassage.includes('prove'));

  // Paragraph spelling sanitizer converts Para / ¶ to Paragraph / Paragraphs
  assert.equal(sanitizeParagraphTerms('Check Para 2 and Paras 3-4 (¶5).'), 'Check Paragraph 2 and Paragraphs 3-4 (Paragraph 5).');
});

test('15. Section 8 required output format: Section Summary Table & per-section Canvas feedback separating deductions from 0-pt tips', async () => {
  const { normalizeGeminiResponse } = await import('../src/utils/geminiGrader.js');
  const { generateStudentMarkdownReport, generateBatchCsv } = await import('../src/utils/exporters.js');

  const { paper, l1, l2, wc, stylo, baseline } = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Microbial signaling affects immune outcomes in recent studies (Adams and Lee, 2022).',
    { text: 'Introduction', isHeading: true },
    'Patients experienced inflamation in early cohorts (Adams and Lee, 2022). How does dietary fiber change this response?',
    { text: 'Theme 1: Mechanisms', isHeading: true },
    'Dietary fiber shifts gut metabolites across rodent models (Adams and Lee, 2022).',
    { text: 'Discussion', isHeading: true },
    'Limitations include short observation windows and small cohort sizes.',
    { text: 'Faith and Science Integration', isHeading: true },
    'Psalm 139:14 calls believers to humility and stewardship in future scientific vocations.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023, 'Cell Metabolism', 'Metabolic signaling in immune cells', '001'),
  ]);

  // Baseline produces per-section Canvas feedback with explicit Point Deductions vs. No-Penalty Coaching Tips (0 pts)
  assert.equal(baseline.rubricScores.length, 6);
  assert.equal(baseline.studentFeedback.sectionFeedback.length, 6);
  assert.ok(baseline.studentFeedback.canvasAllSections.includes('Overall Score:'));
  assert.ok(baseline.studentFeedback.canvasAllSections.includes('Point Deductions:'));
  assert.ok(baseline.studentFeedback.canvasAllSections.includes('No-Penalty Coaching Tips (0 pts):'));

  // Introduction prose typo ("inflamation") is routed as a 0-pt coaching tip, NOT a point deduction
  const introSec = baseline.rubricScores.find((s) => s.sectionId === 'introduction');
  assert.equal(introSec.missingPoints, 0);
  assert.ok(introSec.coachingTips.some((t) => /inflamation/i.test(t)));
  assert.ok(introSec.canvasFeedback.includes('Point Deductions: None (0 pts deducted).'));
  assert.ok(introSec.canvasFeedback.includes('No-Penalty Coaching Tips (0 pts):'));

  // Bibliography gets Primary/Review waiver tip (0 pts) and consistent full journal tip (0 pts)
  const bibSec = baseline.rubricScores.find((s) => s.sectionId === 'bibliography');
  assert.ok(bibSec.coachingTips.some((t) => /Primary Research Articles/i.test(t)));

  // Markdown export includes Section 8 table headers (Possible | Earned | Deducted) & per-section Canvas feedback & reconciled citation
  const studentObj = { ...paper, layer1: l1, layer2: l2, verifications: {}, stylometry: stylo, writingConsistency: wc, grading: baseline, pointOverrides: {} };
  const md = generateStudentMarkdownReport(studentObj, DEFAULT_CONFIG);
  assert.ok(md.includes('| Assignment Section | Possible | Earned | Deducted | Rubric-Grounded, Zero-Pushback Deductions |'));
  assert.ok(md.includes('Ready-to-Paste Canvas Feedback by Section'));
  assert.ok(md.includes('Yes (year mismatch)'));

  // CSV uses trulyUnused / trulyOrphan counts (0 for year-mismatch pair, anti-double-counting)
  const csv = generateBatchCsv([studentObj], DEFAULT_CONFIG);
  const [headerLine, rowLine] = csv.trim().split('\r\n');
  const headers = headerLine.split(',');
  const cells = rowLine.split(',');
  assert.equal(cells[headers.indexOf('Unused Refs')], '0');
  assert.equal(cells[headers.indexOf('Orphan Citations')], '0');

  // normalizeGeminiResponse sanitizes accidental "Para" abbreviations and merges coaching_tips cleanly
  const gemNorm = normalizeGeminiResponse(
    {
      rubric_scores: {
        sections: [
          {
            section_id: 'introduction',
            earned_points: 18,
            strengths: ['Clear Para 1 biology'],
            missing_points_reasons: ['Para 2 Gap: Needs specific gap (-2 pts)'],
            coaching_tips: ['Polish wording in Para 3'],
            rationale: 'Missing gap in Para 2.',
          },
        ],
      },
      student_feedback: { canvas_paragraph: 'Strong work in Para 1 and Paras 2-3.' },
    },
    baseline,
  );
  const gemIntro = gemNorm.rubricScores.find((s) => s.sectionId === 'introduction');
  assert.ok(!gemIntro.canvasFeedback.includes('Para '), 'Must never emit abbreviated "Para "');
  assert.ok(gemIntro.canvasFeedback.includes('Paragraph 2'));
  assert.ok(gemIntro.coachingTips.some((t) => /Paragraph 3/.test(t)));
  assert.ok(!gemNorm.studentFeedback.canvasParagraph.includes('Para '));
});

test('16. HIIT Abstract→Intro waiver routing & fuzzy coauthor reconciliation (no cascading unused/orphan errors)', () => {
  // Case A: HIIT used in Abstract and undefined in Introduction/Body -> Abstract gets 20/20 (waived), -0.5 routes to Introduction!
  const hiitUndefined = runFullPipeline([
    { text: 'Abstract', isHeading: true },
    'Recent clinical trials evaluate HIIT effects on metabolic health in adults (Adams and Lee, 2023).',
    { text: 'Introduction', isHeading: true },
    'Cardiometabolic interventions comparing HIIT protocols have expanded rapidly (Adams and Lee, 2023). Which protocol helps most?',
    { text: 'Theme 1: Mechanisms', isHeading: true },
    'Mitochondrial biogenesis rises after HIIT training (Adams and Lee, 2023).',
    { text: 'Discussion', isHeading: true },
    'Limitations include short follow-up durations.',
    { text: 'Faith and Science Integration', isHeading: true },
    '1 Corinthians 6:19-20 calls believers to faithful stewardship of physical health in future clinical vocations.',
    { text: 'Bibliography', isHeading: true },
    VALID_REF('Adams', 2023),
  ]);
  const absSec = hiitUndefined.baseline.rubricScores.find((s) => s.sectionId === 'abstract');
  const introSec = hiitUndefined.baseline.rubricScores.find((s) => s.sectionId === 'introduction');
  assert.equal(absSec.earnedPoints, 20, 'Abstract must NOT be penalized for HIIT when also used in Introduction');
  assert.equal(introSec.earnedPoints, 19.5, 'Undefined HIIT deduction (-0.5) must route to Introduction');

  // Case B: Misspelled second author "(Davio and Periera, 2023)" vs "Davio, C., and Pereira, A. 2023." reconciles cleanly (no unused/orphan cascade)
  const coauthorTypo = runFullPipeline([
    { text: 'Body', isHeading: true },
    'Metabolic shifts were reported across cohorts (Davio and Periera, 2023).',
    { text: 'Bibliography', isHeading: true },
    'Primary Research: Davio, C., and Pereira, A. 2023. Gut metabolite profiles in cohorts. Sci. Rep. 14: 105. https://doi.org/10.1038/s41598-2023-105',
  ]);
  assert.equal(coauthorTypo.l2.references[0].firstAuthorLast, 'Davio');
  assert.equal(coauthorTypo.l2.crossCheck.trulyUnusedReferences.length, 0);
  assert.equal(coauthorTypo.l2.crossCheck.trulyOrphanCitations.length, 0);
  assert.equal(coauthorTypo.baseline.sourceCounts.eligiblePeerReviewed, 1);
  assert.equal(coauthorTypo.baseline.deductionSummary.find((r) => r.id === 'unused_missing_refs').points, 0);
});

test('17. Calibrated 140-point benchmark scores match rubric totals, percentages, and letter grades exactly', async () => {
  const { CALIBRATION_BENCHMARKS, getLetterGrade } = await import('../src/data/rubric.js');
  assert.equal(CALIBRATION_BENCHMARKS.length, 5);
  for (const bench of CALIBRATION_BENCHMARKS) {
    const sum = bench.sections.reduce((acc, x) => acc + x, 0);
    assert.equal(sum, bench.total, `${bench.id} section sum must equal ${bench.total}`);
    const g = getLetterGrade(bench.total, 140);
    assert.equal(g.pct, bench.pct, `${bench.id} percentage must equal ${bench.pct}%`);
    assert.equal(g.letter, bench.letter, `${bench.id} letter grade must equal ${bench.letter}`);
  }
});




