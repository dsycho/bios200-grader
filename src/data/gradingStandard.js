/**
 * Locked BIOS 200 Review Paper Grading Standard — Runtime Configuration (140 Points).
 *
 * Single source of truth for deterministic caps, thresholds, active deductions,
 * and class-wide waivers imported directly by Layers 1–4, exporters, and UI views
 * (not just prompt text).
 */

export const LOCKED_GRADING_STANDARD = Object.freeze({
  version: 'BIOS-200-Locked-140pt',
  philosophy:
    'Apply clear, evident errors only (objective absences, factual/biological/methodological inaccuracies, verbatim copying, direct quotes, citation/reference errors, acronym errors, and literal rubric misses). Do not deduct for subjective writing polish, conversational tone, or minor stylistic variation. Always write out Paragraph / Paragraphs (never abbreviate as Para).',
  totalPoints: 140,

  defaults: Object.freeze({
    minWords: 2000,
    minSources: 10,
    recencyYears: 10,
    minPrimary: 5, // Toggleable to 4
    toggleableMinPrimary: Object.freeze([5, 4]),
    minReviews: 2,
  }),

  originality: Object.freeze({
    floorWords: 10,
    patchwritingMinWords: 10,
    patchwritingMaxWords: 14,
    patchwritingDeduction: 0.5,
    verbatimMinWords: 15,
    verbatimDeduction: 2.0,
    verbatimBodyRange: Object.freeze([1.5, 2.0]),
    // Turnitin matches: 10–14 consecutive copied words are patchwriting (-0.5 each, like a source-abstract match)
    turnitinPatchwritingFlagOnly: false,
    // Under 10 consecutive words is no penalty, unless the passage mirrors the source's structure: 75%+ of its
    // words matched (-0.5)
    structuralMirroringShare: 0.75,
    structuralMirroringDeduction: 0.5,
    sectionVoiceCaps: Object.freeze({
      abstract: 2,
      introduction: 2,
      body: 4,
      discussion: 2,
      faith_science: 2,
    }),
    neverReportFakeAiPercentage: true,
  }),

  scientificVoice: Object.freeze({
    acronymErrorDeduction: 0.5,
    waiveDefinedButUnusedAcronym: true,
    waiveAbstractAcronymIfDefinedInIntro: true,
    proveSingleDeduction: 0.5,
    proveSystemicCap: 1.0,
    directQuoteSingleSource: 0.5,
    directQuoteMultiSourceCap: 1.0,
    directQuoteBlockDeduction: 2.0,
    directQuoteBlockMinWords: 40,
    directQuoteBlockMinSentences: 3,
    biblicalQuotesExemptInFaithScience: true,
    primaryDepthRequiredPerTheme: 2,
    primaryDepthTotalRequired: 4,
    shortWordCountTiers: Object.freeze([
      Object.freeze({ maxDeficit: 249, deduction: 2 }),
      Object.freeze({ maxDeficit: 499, deduction: 4 }),
      Object.freeze({ maxDeficit: Infinity, deduction: 6 }),
    ]),
    shortWordCountCap: 6,
  }),

  pechenik: Object.freeze({
    inTextCap: 4,
    inTextIsolatedDeduction: 0.5,
    inTextSystemicDeduction: 1.0,
    missingCommaBeforeYearCap: 0.5,
    yearMismatchIsolatedDeduction: 0.5,
    yearMismatchSystemicCap: 1.0,
    bibFormatCap: 6,
    bibIsolatedDeduction: 0.5,
    bibSystemicDeduction: 1.0,
    bibMechanicsDevelopingScore: 3.0,
    bibMechanicsDevelopingDeduction: 3.0,
    // Bibliography 6a "Source Count & Type" is worth 8 points: unused/missing/duplicate entries, authenticity and
    // recency, and the source and primary-research minimums together never take more than 8
    sourceCountTypeCap: 8,
    sourceAuthenticityCap: 8,
    unusedMissingDuplicateCap: 8,
    fabricatedDeduction: 2.0,
    mismatchedDeduction: 2.0,
    duplicateDeduction: 2.0,
    missingOrUnusedDeduction: 2.0,
    nonPeerReviewedDeduction: 2.0,
    clearlyOutOfDateDeduction: 1.0,
    borderlineRecencyGraceYears: 1,
    // Pechenik reference lists separate every author with commas: no "and" or "&" before the last one is required
    requireAndBeforeFinalAuthor: false,
    allowMissingIssueForArticleNumberOrVolumeOnly: true,
    antiDoubleCountingYearMismatch: true,
    antiDoubleCountingAuthorTypo: true,
  }),

  activeDeductions: Object.freeze({
    misspelledAuthorSurnameIsolated: 0.5,
    misspelledAuthorSurnameSystemicCap: 1.0,
    duplicatedParagraphDeduction: 1.5,
    binomialNomenclatureDeduction: 0.5,
    alternatingEtAlItalicsDeduction: 1.0,
    writingConsistencyCap: 3.0,
    faithVocationMissingDeduction: 1.0,
  }),

  waivers: Object.freeze({
    primaryVsReviewTagging: true,
    borderlineRecencySources: true,
    endOfBlockCitations: true,
    documentPageNumberingAndOrphanedHeadings: true,
    unabbreviatedMultiWordJournalsIfConsistent: true,
    consistentItalicizationAndColonSpacing: true,
    apostrophesUsUkHyphenationOrdinalsConversational: true,
    proseSpellingAndTypos: true,
    faithLiteraryGenreAndHistoricalContext: true,
    introductionExtrapolation: true,
    extraPrimaryAndReviewDepthPenalty: true,
    definedButUnusedAcronyms: true,
  }),

  formatting: Object.freeze({
    spellOutParagraph: true,
  }),
});

/**
 * Anonymized calibrated 140-point reference benchmarks (from locked BIOS 200 calibration).
 * Student names are omitted because this repository is public.
 */
export const CALIBRATION_BENCHMARKS = Object.freeze([
  Object.freeze({ id: 'calibrated-1', total: 127.5, pct: 91.1, letter: 'A', sections: Object.freeze([20.0, 18.0, 35.5, 19.0, 19.0, 16.0]) }),
  Object.freeze({ id: 'calibrated-2', total: 127.0, pct: 90.7, letter: 'A', sections: Object.freeze([20.0, 18.5, 34.5, 19.0, 20.0, 15.0]) }),
  Object.freeze({ id: 'calibrated-3', total: 125.5, pct: 89.6, letter: 'B', sections: Object.freeze([20.0, 18.0, 34.5, 20.0, 20.0, 13.0]), note: 'Abstract acronym waiver routed to Introduction' }),
  Object.freeze({ id: 'calibrated-4', total: 123.5, pct: 88.2, letter: 'B', sections: Object.freeze([19.5, 15.0, 34.5, 18.5, 20.0, 16.0]) }),
  Object.freeze({ id: 'calibrated-5', total: 119.0, pct: 85.0, letter: 'B', sections: Object.freeze([17.5, 17.5, 34.0, 18.0, 19.0, 13.0]) }),
]);

/**
 * Merges optional caller overrides with LOCKED_GRADING_STANDARD so runtime modules
 * always resolve deterministic caps and waivers from the runtime config object.
 */
export function resolveGradingStandard(config = null) {
  const custom = config?.standard;
  if (!custom || typeof custom !== 'object') return LOCKED_GRADING_STANDARD;
  return {
    ...LOCKED_GRADING_STANDARD,
    ...custom,
    defaults: { ...LOCKED_GRADING_STANDARD.defaults, ...(custom.defaults || {}) },
    originality: {
      ...LOCKED_GRADING_STANDARD.originality,
      ...(custom.originality || {}),
      sectionVoiceCaps: {
        ...LOCKED_GRADING_STANDARD.originality.sectionVoiceCaps,
        ...(custom.originality?.sectionVoiceCaps || {}),
      },
    },
    scientificVoice: {
      ...LOCKED_GRADING_STANDARD.scientificVoice,
      ...(custom.scientificVoice || {}),
    },
    pechenik: {
      ...LOCKED_GRADING_STANDARD.pechenik,
      ...(custom.pechenik || {}),
    },
    activeDeductions: {
      ...LOCKED_GRADING_STANDARD.activeDeductions,
      ...(custom.activeDeductions || {}),
    },
    waivers: {
      ...LOCKED_GRADING_STANDARD.waivers,
      ...(custom.waivers || {}),
    },
    formatting: {
      ...LOCKED_GRADING_STANDARD.formatting,
      ...(custom.formatting || {}),
    },
  };
}

/**
 * Enforces the locked rule: always write out "Paragraph" / "Paragraphs",
 * never abbreviate as "Para" / "Paras" or "¶".
 */
export function sanitizeParagraphTerms(text) {
  if (!text || typeof text !== 'string') return text || '';
  return text
    .replace(/¶\s*(\d+)/g, 'Paragraph $1')
    .replace(/\bParas\.?(?=\s+[A-Z0-9])/g, 'Paragraphs')
    .replace(/\bPara\.?(?=\s+[A-Z0-9])/g, 'Paragraph')
    .replace(/\bparas\.?(?=\s+[a-z0-9])/g, 'paragraphs')
    .replace(/\bpara\.?(?=\s+[a-z0-9])/g, 'paragraph');
}
