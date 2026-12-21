/**
 * Layer 4b: Deterministic Baseline Rubric Scorer + Live Gemini REST API Deep Grader.
 * Aligned to the updated BIOS 200 – Final Review Paper Grading Instructions:
 * - Strict eligible source counting (verified + peer-reviewed + within recency + cited in-text, no duplicates)
 * - 11 structured error categories (Section 7C) with location, original, explanation, suggested correction, deduction
 * - 14-row Final Point Deduction Summary (Section 7D) avoiding double-penalties
 * - Single-paragraph Canvas-ready Student-Facing Feedback (Section 7E)
 * - Strictly omits deprecated `temperature`, `top_p`, and `top_k` parameters in Gemini API requests.
 */

import { BIOS200_RUBRIC, TOTAL_RUBRIC_POINTS, getLetterGrade } from '../data/rubric.js';
import { VERIFICATION_STATUS } from './sourceVerifier.js';
import { SCRIPTURE_BOOK_REGEX } from './complianceAndForensics.js';
import {
  describeInTextErrors,
  inTextErrorKind,
  describeBibErrors,
  bibErrorKind,
  describeSpellingErrors,
  describeAcronymErrors,
  describeConsistencyErrors,
  describeReferenceMismatches,
  sizeNote,
  themeHeadingsNote,
  scriptureRefsNote,
  DISCUSSES_LIMITATIONS_REGEX,
} from './sectionSummaries.js';

export const ERROR_CATEGORIES = [
  { id: 'academic_integrity', number: 1, title: 'Academic integrity and insufficient paraphrasing' },
  { id: 'scientific_quotations', number: 2, title: 'Scientific quotations' },
  { id: 'pechenik_intext', number: 3, title: 'Pechenik in-text citation errors' },
  { id: 'pechenik_bibliography', number: 4, title: 'Pechenik bibliography formatting errors' },
  { id: 'missing_duplicate_unused_refs', number: 5, title: 'Missing, duplicate, or unused references' },
  { id: 'fabricated_mismatched_refs', number: 6, title: 'Fabricated, mismatched, or unverifiable references' },
  { id: 'scientific_accuracy', number: 7, title: 'Scientific inaccuracies and misinterpretations' },
  { id: 'spelling_typos', number: 8, title: 'Spelling and typographical errors' },
  { id: 'acronyms', number: 9, title: 'Acronym and abbreviation inconsistencies' },
  { id: 'writing_consistency', number: 10, title: 'Internal writing and formatting inconsistencies' },
  { id: 'missing_requirements', number: 11, title: 'Missing assignment requirements' },
];

export const DEDUCTION_SUMMARY_ROWS = [
  { id: 'word_count_sections', label: 'Word count and required sections', rubricSectionId: 'body' },
  { id: 'min_peer_sources', label: 'Minimum peer-reviewed source requirements', rubricSectionId: 'bibliography' },
  { id: 'min_primary_sources', label: 'Minimum primary research requirement', rubricSectionId: 'bibliography' },
  { id: 'academic_integrity', label: 'Academic integrity and paraphrasing', rubricSectionId: 'body' },
  { id: 'scientific_quotations', label: 'Scientific quotations', rubricSectionId: 'body' },
  { id: 'pechenik_intext', label: 'Pechenik in-text citations', rubricSectionId: 'body' },
  { id: 'pechenik_bibliography', label: 'Pechenik bibliography formatting', rubricSectionId: 'bibliography' },
  { id: 'reference_authenticity', label: 'Reference authenticity and accuracy', rubricSectionId: 'bibliography' },
  { id: 'unused_missing_refs', label: 'Unused or missing references', rubricSectionId: 'bibliography' },
  { id: 'article_type_distinction', label: 'Research and review article distinction', rubricSectionId: 'bibliography' },
  { id: 'scientific_accuracy', label: 'Scientific accuracy and interpretation', rubricSectionId: 'body' },
  { id: 'spelling_typos', label: 'Spelling and typographical errors', rubricSectionId: 'discussion' },
  { id: 'acronyms', label: 'Acronym and abbreviation inconsistencies', rubricSectionId: 'introduction' },
  { id: 'writing_consistency', label: 'Writing and formatting inconsistencies', rubricSectionId: 'abstract' },
];

function roundHalf(n) {
  return Math.round(n * 2) / 2;
}

function inferRubricSectionId(locationOrSection, fallback = 'body') {
  const s = String(locationOrSection || '').toLowerCase();
  if (!s) return fallback;
  if (/\babstract\b/.test(s)) return 'abstract';
  if (/\bintroduction\b|\bintro\b/.test(s)) return 'introduction';
  if (/\bdiscussion\b|\bconclusion/.test(s)) return 'discussion';
  if (/\bfaith\b|\bintegration\b|\bscripture\b/.test(s)) return 'faith_science';
  if (/\bbibliography\b|\breference|\bliterature cited\b/.test(s)) return 'bibliography';
  if (/\bbody\b|\btheme\s*\d/.test(s)) return 'body';
  return fallback;
}

function distributeCappedSectionReasons(
  items,
  cappedTotal,
  categoryLabel,
  fallbackSectionId,
  describeGroup,
  addSectionReason,
) {
  const totalBudget = roundHalf(Math.max(0, cappedTotal));
  if (!items || items.length === 0 || totalBudget <= 0) return;

  const groups = new Map();
  for (const item of items) {
    const secId = inferRubricSectionId(item.location || item.section, fallbackSectionId);
    if (!groups.has(secId)) groups.set(secId, { secId, items: [], weight: 0 });
    const g = groups.get(secId);
    g.items.push(item);
    g.weight += Number(item.deduction) || 0.5;
  }

  const groupList = [...groups.values()].sort((a, b) => b.weight - a.weight);
  if (groupList.length === 1) {
    addSectionReason(groupList[0].secId, categoryLabel, totalBudget, describeGroup(groupList[0].items));
    return;
  }

  const totalWeight = groupList.reduce((s, g) => s + g.weight, 0) || 1;
  const maxSlots = Math.round(totalBudget * 2); // number of 0.5-pt slots

  // Allocate 0.5-pt slots proportionally across groups (guaranteed sum === totalBudget)
  const allocations = groupList.map((g, idx) => {
    if (idx >= maxSlots) return { ...g, pts: 0 };
    const raw = (g.weight / totalWeight) * totalBudget;
    return { ...g, pts: Math.max(0.5, roundHalf(raw)) };
  });

  let allocatedSum = roundHalf(allocations.reduce((s, a) => s + a.pts, 0));
  let guard = 0;
  while (allocatedSum !== totalBudget && guard < 100) {
    guard += 1;
    if (allocatedSum > totalBudget) {
      // Trim 0.5 from the largest allocation > 0.5 (or last non-zero if all are 0.5)
      const cand =
        allocations.find((a) => a.pts > 0.5) ||
        [...allocations].reverse().find((a) => a.pts > 0);
      if (!cand) break;
      cand.pts = roundHalf(cand.pts - 0.5);
    } else {
      allocations[0].pts = roundHalf(allocations[0].pts + 0.5);
    }
    allocatedSum = roundHalf(allocations.reduce((s, a) => s + a.pts, 0));
  }

  const droppedItems = allocations.filter((a) => a.pts <= 0).flatMap((a) => a.items);
  for (let i = 0; i < allocations.length; i += 1) {
    const a = allocations[i];
    if (a.pts <= 0) continue;
    const itemsForDesc = i === 0 && droppedItems.length > 0 ? [...a.items, ...droppedItems] : a.items;
    addSectionReason(a.secId, categoryLabel, a.pts, describeGroup(itemsForDesc));
  }
}

/**
 * The same kind of mistake made several times counts once: -1 for the kind, -0.5 for a one-off mistake.
 * Returns each error's deduction (charged on its first occurrence) and a note, plus the total.
 */
function chargeRepeatsOnce(errors, kindOf) {
  const counts = {};
  for (const err of errors) {
    const kind = kindOf(err);
    counts[kind] = (counts[kind] || 0) + 1;
  }
  const charged = new Set();
  const perError = errors.map((err) => {
    const kind = kindOf(err);
    const repeats = counts[kind];
    const first = !charged.has(kind);
    charged.add(kind);
    if (repeats === 1) return { deduction: 0.5, note: '' };
    return first
      ? { deduction: 1, note: ` (Same mistake ${repeats} times; counted once.)` }
      : { deduction: 0, note: ' (Repeat; already counted.)' };
  });
  const kinds = Object.values(counts);
  return {
    perError,
    total: kinds.reduce((sum, n) => sum + (n > 1 ? 1 : 0.5), 0),
    repeatedKinds: kinds.filter((n) => n > 1).length,
  };
}

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// An orphan citation that clearly means this entry: same surname with another year, or a surname 1–2 letters off
function citationNearlyMatchesRef(c, r) {
  if (!c.firstAuthorNorm || !r.firstAuthorNorm) return false;
  if (c.firstAuthorNorm === r.firstAuthorNorm) return Boolean(c.year && r.year && c.year !== r.year);
  if (c.firstAuthorNorm.length < 4 || r.firstAuthorNorm.length < 4) return false;
  if (c.year && r.year && c.year !== r.year) return false;
  return editDistance(c.firstAuthorNorm, r.firstAuthorNorm) <= 2;
}

function suggestInTextCorrection(err) {
  if (err.suggestedCorrection) return err.suggestedCorrection;
  const txt = err.citationText || '';
  if (/&/.test(txt)) return txt.replace(/&/g, 'and');
  if (/\bet\.?\s+al\b(?!\.)/i.test(txt)) return txt.replace(/\bet\.?\s+al\b/gi, 'et al.');
  if (/\bet\.\s+al\.?/i.test(txt)) return txt.replace(/\bet\.\s+al\.?/gi, 'et al.');
  if (/,\s*et\s+al\.?/i.test(txt)) return txt.replace(/,\s*et\s+al\.?/gi, ' et al.');
  if (/Missing comma before publication year/i.test(err.message)) {
    return txt.replace(/\s+((?:19|20)\d{2}[a-z]?)/, ', $1');
  }
  if (/clumped|trailing/i.test(err.rule || '')) {
    return 'Place each citation immediately after the specific claim or study result it supports.';
  }
  return 'Format per Pechenik style: (Last, Year), (Last and Last, Year), or (Last et al., Year).';
}

function suggestRefCorrection(ref, message) {
  if (/APA-style parentheses around year/i.test(message)) {
    return `${ref.firstAuthorLast || 'Last'}, F.M. ${ref.year || 'Year'}. (remove parentheses around year)`;
  }
  if (/Uses "&"/i.test(message)) return 'Replace "&" with "and" (or comma separation) in author list.';
  if (/Uses "et al\."/i.test(message)) return 'List all authors (Last, F.M., ...) instead of "et al." in the bibliography.';
  if (/First name spelled out/i.test(message)) return 'Use initials after each surname (e.g., Last, F.M.).';
  if (/Title Case/i.test(message)) return 'Convert article title to Sentence case (capitalize only first word, subtitle first word, proper nouns, and acronyms).';
  if (/unabbreviated word/i.test(message)) return 'Abbreviate multi-word journal title per Pechenik QuickGuide (e.g., J., Biol., Sci., Neurosci., Metab., Rep.).';
  if (/Missing DOI|not formatted as an active URL/i.test(message)) return 'Append active DOI URL at end of entry: https://doi.org/...';
  if (/Missing hanging indent/i.test(message)) return 'Apply a 0.5-inch hanging indent to every bibliography entry.';
  if (/Not alphabetized/i.test(message)) return `Move "${ref.firstAuthorLast}" into strict alphabetical order by first author's last name.`;
  if (/Duplicate DOI|same DOI/i.test(message)) return 'Open the DOI, keep the entry whose authors, year, and volume match it, and fix or remove the other.';
  if (/Non-peer-reviewed|HTML library database/i.test(message)) return 'Replace with a peer-reviewed journal article cited via standard Pechenik format + DOI.';
  return 'Format as: Last, F.M., and Last, F.M. Year. Sentence-case title. Abbrev. Journal Vol(Issue): Pages. https://doi.org/...';
}

/**
 * Computes deterministic baseline scores, all 11 error categories (7C),
 * the 14-row deduction summary (7D), and a Canvas-ready feedback paragraph (7E).
 */
export function computeDeterministicBaseline(
  paper,
  layer1,
  layer2,
  verifications,
  stylometry,
  config,
  writingConsistency = null,
) {
  const wc = writingConsistency || {
    spellingErrors: [],
    acronymErrors: [],
    consistencyErrors: [],
    etAlItalics: { checked: false, isAlternating: false },
    totalIssues: 0,
  };

  const errorsByCategory = Object.fromEntries(ERROR_CATEGORIES.map((c) => [c.id, []]));
  const addError = (categoryId, row) => {
    if (errorsByCategory[categoryId]) {
      errorsByCategory[categoryId].push(row);
    }
  };

  const deductionSummaryMap = Object.fromEntries(
    DEDUCTION_SUMMARY_ROWS.map((r) => [r.id, { ...r, points: 0, notes: [] }]),
  );
  const addSummaryDeduction = (rowId, points, note) => {
    const pts = roundHalf(Math.max(0, points));
    if (pts <= 0 || !deductionSummaryMap[rowId]) return;
    deductionSummaryMap[rowId].points = roundHalf(deductionSummaryMap[rowId].points + pts);
    if (note) deductionSummaryMap[rowId].notes.push(note);
  };

  const sectionReasonMap = {
    abstract: [],
    introduction: [],
    body: [],
    discussion: [],
    faith_science: [],
    bibliography: [],
  };
  const addSectionReason = (sectionId, category, points, explanation) => {
    const pts = roundHalf(Math.max(0, points));
    const target = sectionReasonMap[sectionId] ? sectionId : 'body';
    if (pts <= 0 || !explanation) return;
    sectionReasonMap[target].push({ category, points: pts, explanation });
  };

  // Compute per-section paragraph & word counts for concrete "Good" summaries
  const sectionStats = {
    abstract: { paragraphs: 0, words: 0, citations: 0, present: false },
    introduction: { paragraphs: 0, words: 0, citations: 0, present: false },
    body: { paragraphs: 0, words: 0, citations: 0, present: false },
    discussion: { paragraphs: 0, words: 0, citations: 0, present: false },
    faith_science: { paragraphs: 0, words: 0, citations: 0, present: false },
    bibliography: { paragraphs: 0, words: 0, citations: 0, present: false },
  };
  for (const s of layer1.sectionCheck.sections) {
    if (sectionStats[s.id]) sectionStats[s.id].present = Boolean(s.present);
  }
  const paraSectionMap = layer1.sectionCheck.paragraphSections || {};
  for (const p of layer1.split.manuscriptParagraphs || []) {
    const secId = paraSectionMap[p.index];
    if (!secId || !sectionStats[secId]) continue;
    const words = (p.text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
    if (words > 8) {
      sectionStats[secId].paragraphs += 1;
      sectionStats[secId].words += words;
    }
  }
  const allInTextCitations = layer2.citations || [];
  const sourcesBySection = {};
  for (const cite of allInTextCitations) {
    const secId = inferRubricSectionId(cite.section, 'body');
    if (sectionStats[secId]) sectionStats[secId].citations += 1;
    if (!sourcesBySection[secId]) sourcesBySection[secId] = new Set();
    sourcesBySection[secId].add(cite.matchedRefId || `${cite.firstAuthorNorm}|${cite.year}`);
  }
  const sectionParagraphs = (secId) =>
    (layer1.split.manuscriptParagraphs || []).filter((p) => paraSectionMap[p.index] === secId);
  // Theme headings: flagged headings, or short title-like lines, inside the body section
  const themeHeadings = [
    ...new Set(
      sectionParagraphs('body')
        .map((p) => ({ t: p.text.trim(), isHeading: p.isHeading }))
        .filter(
          ({ t, isHeading }) =>
            t.length <= (isHeading ? 220 : 150) &&
            !/[.!?]$/.test(t) &&
            t.split(/\s+/).length >= 2 &&
            !/^(?:body(?:\s+paragraphs)?|themes?(?:\s*\d+)?)\s*:?$/i.test(t) &&
            // section labels such as "Body Paragraphs - Themes 1&2:" are not theme names
            !/\bbody\s+paragraphs?\b|^themes?\s*\d\s*(?:&|and)\s*\d/i.test(t),
        )
        .map(({ t }) => t),
    ),
  ];

  // --- Evaluate Source Eligibility strictly per Section 4 ---
  // Only verified (or unverified-pending when live verify hasn't run yet), peer-reviewed, within-10-yr, non-duplicate, CITED sources count!
  const refs = layer2.references;
  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - config.recencyYears;
  const hasRunVerification = Object.keys(verifications || {}).length > 0;

  let verifiedCount = 0;
  let outOfDateCount = 0;
  let mismatchCount = 0;
  let fabricatedCount = 0;
  let unverifiableCount = 0;
  let nonPeerCount = 0;

  for (const ref of refs) {
    const v = verifications?.[ref.id];
    if (ref.isNonPeerReviewedUrl) nonPeerCount += 1;
    if (v) {
      if (v.status === VERIFICATION_STATUS.VERIFIED) verifiedCount += 1;
      else if (v.status === VERIFICATION_STATUS.OUT_OF_DATE) outOfDateCount += 1;
      else if (v.status === VERIFICATION_STATUS.MISMATCH) mismatchCount += 1;
      else if (v.status === VERIFICATION_STATUS.FABRICATED) fabricatedCount += 1;
      else if (v.status === VERIFICATION_STATUS.UNVERIFIABLE) unverifiableCount += 1;
    } else if (ref.year && ref.year < cutoffYear) {
      outOfDateCount += 1;
    }
  }

  // A reference cited with the wrong year ("Saccone et al., 2025" vs. "Saccone … 2026") or a misspelled
  // surname ("Jahan-Milhan" vs. "Jahan-Mihan") is still cited; the mismatch is deducted once under unused/missing references.
  const isYearMismatchCited = (r) => layer2.crossCheck.orphanCitations.some((c) => citationNearlyMatchesRef(c, r));

  const isRefEligibleAndCited = (r) => {
    if (r.isNonPeerReviewedUrl || r.isDuplicateDoi) return false;
    const citedCount = layer2.crossCheck.refUsageCounts[r.id] || 0;
    if (citedCount === 0 && !isYearMismatchCited(r)) return false; // Section 4: must be cited in-text to count!
    const v = verifications?.[r.id];
    if (hasRunVerification) {
      return v?.status === VERIFICATION_STATUS.VERIFIED;
    }
    return !r.year || r.year >= cutoffYear;
  };

  const eligibleRefs = refs.filter(isRefEligibleAndCited);
  const eligiblePeerReviewedCited = eligibleRefs.length;

  const eligiblePrimaryCited = eligibleRefs.filter((r) => {
    const v = verifications?.[r.id];
    if (r.declaredType === 'primary') return v?.inferredArticleKind !== 'review';
    if (r.declaredType === 'unspecified') return v?.inferredArticleKind === 'primary';
    return false;
  }).length;

  const eligibleReviewCited = eligibleRefs.filter((r) => {
    const v = verifications?.[r.id];
    return r.declaredType === 'review' || (r.declaredType === 'unspecified' && v?.inferredArticleKind === 'review');
  }).length;

  const withinTenYearsCount = refs.filter((r) => {
    if (r.isDuplicateDoi) return false;
    const v = verifications?.[r.id];
    const yr = v?.verifiedRecord?.year || r.year;
    return yr ? yr >= cutoffYear : false;
  }).length;

  // --- Category 11: Missing Assignment Requirements & Word Count ---
  for (const sec of layer1.sectionCheck.sections) {
    if (!sec.present) {
      const rubSec = BIOS200_RUBRIC.find((r) => r.id === sec.id);
      const pts = rubSec ? rubSec.maxPoints : 10;
      addError('missing_requirements', {
        location: 'Overall Structure',
        original: `Missing section: ${sec.label}`,
        explanation: `Required section "${sec.label}" was not found in the manuscript.`,
        correction: `Add a complete ${sec.label} section meeting the BIOS 200 rubric criteria.`,
        deduction: pts,
      });
      addSummaryDeduction('word_count_sections', pts, `Missing required section: ${sec.label}.`);
      addSectionReason(
        sec.id,
        'Missing required section',
        pts,
        `Required "${sec.label}" section was not detected in the manuscript.`,
      );
    }
  }

  if (!layer1.wordCountMeetsMin) {
    const deficit = layer1.wordCountDeficit;
    const pts = deficit >= 500 ? 6 : deficit >= 250 ? 4 : 2;
    addError('missing_requirements', {
      location: 'Manuscript Word Count',
      original: `${layer1.split.manuscriptWordCount.toLocaleString()} words (excl. bibliography)`,
      explanation: `${deficit.toLocaleString()} words below the ${config.minWords.toLocaleString()}-word minimum excluding bibliography.`,
      correction: `Expand scientific analysis and synthesis to at least ${config.minWords.toLocaleString()} words excluding bibliography.`,
      deduction: pts,
    });
    addSummaryDeduction(
      'word_count_sections',
      pts,
      `Word count excluding bibliography is ${layer1.split.manuscriptWordCount.toLocaleString()} (${deficit} below ${config.minWords.toLocaleString()} min).`,
    );
    addSectionReason(
      'body',
      'Word count',
      pts,
      `${layer1.split.manuscriptWordCount.toLocaleString()} words (${deficit.toLocaleString()} short of ${config.minWords.toLocaleString()} min).`,
    );
  }

  // --- Category 2: Scientific Quotations (Biblical quotes permitted in Faith & Science!) ---
  if (layer1.quotes.scientificQuotes.length > 0) {
    let quoteTotal = 0;
    for (const q of layer1.quotes.scientificQuotes) {
      const pts = 1.5;
      quoteTotal += pts;
      addError('scientific_quotations', {
        location: `${q.section} (¶${q.paragraphIndex + 1})`,
        original: q.quote,
        explanation: `Direct quotation from scientific source${q.associatedSource ? ` (${q.associatedSource})` : ''}; scientific direct quotations are not permitted (Biblical quotes in Faith & Science only).`,
        correction: 'Paraphrase the finding completely in original scientific wording and cite the source.',
        deduction: pts,
      });
    }
    const cappedQuotePts = Math.min(6, quoteTotal);
    addSummaryDeduction(
      'scientific_quotations',
      cappedQuotePts,
      `${layer1.quotes.scientificQuotes.length} direct scientific quotation(s) found.`,
    );
    distributeCappedSectionReasons(
      layer1.quotes.scientificQuotes.map((q) => ({ ...q, deduction: 1.5 })),
      cappedQuotePts,
      'Scientific direct quotes',
      'body',
      (group) => `${group.length} direct scientific quote(s) — must paraphrase.`,
      addSectionReason,
    );
  }

  // --- Category 3: Pechenik In-Text Citation Errors ---
  if (layer2.inTextErrors.length > 0) {
    // The same citation mistake repeated through the paper counts once (-1); a one-off mistake is -0.5
    const inTextCharges = chargeRepeatsOnce(layer2.inTextErrors, inTextErrorKind);
    layer2.inTextErrors.forEach((err, i) => {
      addError('pechenik_intext', {
        location: `${err.section} (¶${err.paragraphIndex + 1})`,
        original: err.citationText || err.segment || '',
        explanation: `${err.message}${inTextCharges.perError[i].note}`,
        correction: suggestInTextCorrection(err),
        deduction: inTextCharges.perError[i].deduction,
      });
    });
    const inTextPts = Math.min(4, roundHalf(inTextCharges.total));
    addSummaryDeduction(
      'pechenik_intext',
      inTextPts,
      `${layer2.inTextErrors.length} in-text Pechenik formatting/placement error(s)${inTextCharges.repeatedKinds > 0 ? `; ${inTextCharges.repeatedKinds} repeated mistake(s) counted once at -1 each` : ''}.`,
    );
    addSectionReason(
      'body',
      'In-text citations',
      inTextPts,
      describeInTextErrors(layer2.inTextErrors, suggestInTextCorrection),
    );
  }

  // --- Category 4: Pechenik Bibliography Formatting Errors ---
  const formatOnlyRefErrors = layer2.referenceListErrors.filter(
    (e) => e.rule !== 'duplicate_doi' && e.rule !== 'article_type_distinction',
  );
  if (formatOnlyRefErrors.length > 0) {
    // The same mistake repeated across entries counts once: -1 for the kind, -0.5 for a one-off mistake
    const bibCharges = chargeRepeatsOnce(formatOnlyRefErrors, (err) => bibErrorKind(err.message));
    formatOnlyRefErrors.forEach((err, i) => {
      const ref = refs.find((r) => r.id === err.refId) || {};
      addError('pechenik_bibliography', {
        location: err.refLabel ? `Bibliography — ${err.refLabel}` : 'Bibliography',
        original: ref.raw ? ref.raw.slice(0, 140) : err.refLabel || 'Reference list',
        explanation: `${err.message}${bibCharges.perError[i].note}`,
        correction: err.suggestedCorrection || suggestRefCorrection(ref, err.message),
        deduction: bibCharges.perError[i].deduction,
      });
    });
    const bibFmtPts = Math.min(6, roundHalf(bibCharges.total));
    addSummaryDeduction(
      'pechenik_bibliography',
      bibFmtPts,
      `${formatOnlyRefErrors.length} Pechenik bibliography formatting error(s)${bibCharges.repeatedKinds > 0 ? `; ${bibCharges.repeatedKinds} repeated mistake(s) counted once at -1 each` : ''}.`,
    );
    addSectionReason(
      'bibliography',
      'Pechenik formatting',
      bibFmtPts,
      describeBibErrors(formatOnlyRefErrors, refs.length),
    );
  }

  // Primary vs Review article distinction
  if (refs.length > 0 && !layer2.hasExplicitTypeDistinction) {
    addError('missing_requirements', {
      location: 'Bibliography',
      original: 'Single ungrouped reference list',
      explanation: 'Primary research articles and review articles are not clearly separated or distinguished.',
      correction: 'Separate entries under "Primary Research Articles" and "Review Articles" headings (or consistently label/highlight each type).',
      deduction: 2,
    });
    addSummaryDeduction(
      'article_type_distinction',
      2,
      'Primary research and review articles are not distinguished in the bibliography.',
    );
    addSectionReason(
      'bibliography',
      'Primary vs. review',
      2,
      'Not separated by heading, label, or highlight color.',
    );
  }

  // --- Category 5: Missing, Duplicate, or Unused References ---
  for (const r of layer2.crossCheck.unusedReferences) {
    // An orphan citation with the same surname and another year, or a misspelled surname, points at this entry
    const yearMismatchOrphan = layer2.crossCheck.orphanCitations.find((c) => citationNearlyMatchesRef(c, r));
    addError('missing_duplicate_unused_refs', {
      location: `Bibliography — ${r.firstAuthorLast || r.id} (${r.year || 'n.d.'})`,
      original: r.raw.slice(0, 140),
      explanation: yearMismatchOrphan
        ? yearMismatchOrphan.firstAuthorNorm === r.firstAuthorNorm
          ? `Unused reference (likely year mismatch: text cites ${yearMismatchOrphan.fullParen} while bibliography lists ${r.year}).`
          : `Cited under a misspelled name: text cites ${yearMismatchOrphan.fullParen} but the bibliography lists ${r.firstAuthorLast}.`
        : 'Listed in the bibliography but never cited in the text of the paper.',
      correction: yearMismatchOrphan
        ? yearMismatchOrphan.firstAuthorNorm === r.firstAuthorNorm
          ? `Verify actual publication year and align both the in-text citation and bibliography entry.`
          : `Spell the author's name the same way in the text and the bibliography (${r.firstAuthorLast}).`
        : 'Cite this source in the paper where relevant or remove it from the bibliography.',
      // A misspelled surname is already deducted under spelling; a year mismatch or a truly unused entry is deducted here
      deduction: yearMismatchOrphan && yearMismatchOrphan.firstAuthorNorm !== r.firstAuthorNorm ? 0 : 1.5,
    });
  }

  // A source missing from the bibliography is deducted once, however many times the text cites it
  const missingSourceKey = (c) => `${c.firstAuthorNorm}|${c.year ?? ''}`;
  const deductedMissingSources = new Set();
  for (const c of layer2.crossCheck.orphanCitations) {
    const yearMismatchRef = layer2.crossCheck.unusedReferences.find((r) => citationNearlyMatchesRef(c, r));
    const isRepeatCitation = deductedMissingSources.has(missingSourceKey(c));
    deductedMissingSources.add(missingSourceKey(c));
    addError('missing_duplicate_unused_refs', {
      location: `${c.section} (¶${c.paragraphIndex + 1})`,
      original: c.fullParen,
      explanation: yearMismatchRef
        ? `Orphan in-text citation (does not match bibliography entry ${yearMismatchRef.firstAuthorLast} ${yearMismatchRef.year} exactly).`
        : 'Cited in-text but has no corresponding entry in the bibliography.',
      correction: yearMismatchRef
        ? `Make the in-text author and year match the bibliography entry (${yearMismatchRef.firstAuthorLast}, ${yearMismatchRef.year}).`
        : 'Add the complete Pechenik bibliography entry with active DOI, or correct the author/year.',
      deduction: yearMismatchRef || isRepeatCitation ? 0 : 1.5, // Avoid double-penalizing the exact same year-mismatch pair!
    });
  }

  for (const dup of layer2.duplicateReferences || []) {
    const dupTag = `${dup.firstAuthorLast} (${dup.year || 'n.d.'})`;
    addError('missing_duplicate_unused_refs', {
      location: `Bibliography — ${dup.duplicateOfLabel} / ${dupTag}`,
      original: dup.raw.slice(0, 140),
      explanation: `${dup.duplicateOfLabel} and ${dupTag} share DOI ${dup.doi}, so they count as one source. One of the two entries is duplicated or misattributed.`,
      correction: 'Open the DOI, keep the entry whose authors, year, and volume match it, and fix or remove the other.',
      deduction: 2,
    });
  }

  const unusedMissingPts =
    errorsByCategory.missing_duplicate_unused_refs.reduce((sum, e) => sum + (e.deduction || 0), 0);
  if (unusedMissingPts > 0) {
    const cappedUnusedPts = Math.min(6, unusedMissingPts);
    addSummaryDeduction(
      'unused_missing_refs',
      cappedUnusedPts,
      `${layer2.crossCheck.unusedReferences.length} unused ref(s), ${deductedMissingSources.size} source(s) cited but not in the bibliography${layer2.crossCheck.orphanCitations.length > deductedMissingSources.size ? ` (${layer2.crossCheck.orphanCitations.length} citations)` : ''}, ${(layer2.duplicateReferences || []).length} duplicate DOI(s).`,
    );
    const pairs = [];
    for (const cite of layer2.crossCheck.orphanCitations) {
      const ref = layer2.crossCheck.unusedReferences.find((r) => citationNearlyMatchesRef(cite, r));
      if (ref) pairs.push({ cite, ref });
    }
    const mismatchNote = describeReferenceMismatches({
      unused: layer2.crossCheck.unusedReferences,
      orphans: layer2.crossCheck.orphanCitations,
      duplicates: layer2.duplicateReferences || [],
      pairs,
    });
    addSectionReason('bibliography', 'Unused / missing / duplicate refs', cappedUnusedPts, mismatchNote);
  }

  // --- Category 6: Fabricated, Mismatched, or Unverifiable References ---
  for (const ref of refs) {
    const v = verifications?.[ref.id];
    const refTag = `${ref.firstAuthorLast || ref.id} (${ref.year || 'n.d.'})`;
    if (!v) continue;
    if (v.status === VERIFICATION_STATUS.FABRICATED) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Confirmed Fabricated / Likely AI-Generated: ${v.summary}`,
        correction: 'Remove fabricated reference and replace with a verified, real peer-reviewed journal article.',
        deduction: 5,
      });
    } else if (v.status === VERIFICATION_STATUS.MISMATCH) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Metadata Mismatch / Partially Fabricated: ${v.discrepancies?.join(' ') || v.summary}`,
        correction: v.verifiedRecord
          ? `Verify whether you meant: ${v.verifiedRecord.firstAuthorFamily} et al. (${v.verifiedRecord.year}). ${v.verifiedRecord.title}`
          : 'Cross-check exact authors, title, journal, year, and DOI against the publisher record.',
        deduction: 3,
      });
    } else if (v.status === VERIFICATION_STATUS.OUT_OF_DATE) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Outside ${config.recencyYears}-year recency window (published before ${cutoffYear}).`,
        correction: `Replace with a peer-reviewed source published in ${cutoffYear} or later.`,
        deduction: 1,
      });
    } else if (v.status === VERIFICATION_STATUS.UNVERIFIABLE) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Unverifiable (Manual Instructor Review Needed): ${v.summary}`,
        correction: 'Verify manually in PubMed/Google Scholar and supply an active DOI link.',
        deduction: 0,
      });
    }
  }

  const authPts = fabricatedCount * 5 + mismatchCount * 3 + outOfDateCount * 1 + nonPeerCount * 2;
  if (authPts > 0) {
    const cappedAuthPts = Math.min(10, authPts);
    const summaryNote =
      [
        fabricatedCount ? `${fabricatedCount} fabricated` : '',
        mismatchCount ? `${mismatchCount} mismatched` : '',
        outOfDateCount ? `${outOfDateCount} out-of-date` : '',
        nonPeerCount ? `${nonPeerCount} non-peer-reviewed URL(s)` : '',
      ]
        .filter(Boolean)
        .join(', ') + '.';
    addSummaryDeduction('reference_authenticity', cappedAuthPts, summaryNote);
    addSectionReason('bibliography', 'Source authenticity & recency', cappedAuthPts, summaryNote);
  }

  // Minimum source count & primary research count (strictly counting eligible cited sources!)
  if (eligiblePeerReviewedCited < config.minSources) {
    const missing = config.minSources - eligiblePeerReviewedCited;
    const pts = missing >= 3 ? 4 : missing === 2 ? 2.5 : 1.5;
    addError('missing_requirements', {
      location: 'Bibliography Source Count',
      original: `${eligiblePeerReviewedCited} eligible cited peer-reviewed source(s) (of ${refs.length} listed)`,
      explanation: `Fewer than ${config.minSources} eligible, peer-reviewed, cited sources within the past ${config.recencyYears} years.`,
      correction: `Include and cite at least ${config.minSources} verified peer-reviewed articles published since ${cutoffYear}.`,
      deduction: pts,
    });
    const note = `${eligiblePeerReviewedCited} of ${config.minSources} required eligible peer-reviewed sources.`;
    addSummaryDeduction('min_peer_sources', pts, note);
    addSectionReason('bibliography', 'Source minimum', pts, note);
  }

  // Highlight colors that can't be matched to primary/review leave the primary count to the instructor
  const primaryCountKnown = hasRunVerification || (layer2.hasExplicitTypeDistinction && !layer2.highlightTypesUnresolved);
  if (eligiblePrimaryCited < config.minPrimary && refs.length > 0 && primaryCountKnown) {
    addError('missing_requirements', {
      location: 'Bibliography Primary Research Count',
      original: `${eligiblePrimaryCited} eligible cited primary research article(s)`,
      explanation: `Fewer than ${config.minPrimary} clearly verified/distinguished primary research articles cited in the paper.`,
      correction: `Cite at least ${config.minPrimary} eligible primary research studies and clearly label them in the bibliography.`,
      deduction: 2,
    });
    const note = `${eligiblePrimaryCited} of ${config.minPrimary} required primary research articles.`;
    addSummaryDeduction('min_primary_sources', 2, note);
    addSectionReason('bibliography', 'Primary research minimum', 2, note);
  }

  // --- Categories 8, 9, 10: Spelling/Typos, Acronyms, Internal Writing & Formatting Consistency ---
  for (const e of wc.spellingErrors) addError('spelling_typos', e);
  if (wc.spellingErrors.length > 0) {
    const pts = Math.min(3, roundHalf(wc.spellingErrors.reduce((s, e) => s + (e.deduction || 0.25), 0)));
    addSummaryDeduction('spelling_typos', pts, `${wc.spellingErrors.length} spelling/typographical error(s) detected.`);
    distributeCappedSectionReasons(
      wc.spellingErrors,
      pts,
      'Spelling & typos',
      'body',
      describeSpellingErrors,
      addSectionReason,
    );
  }

  for (const e of wc.acronymErrors) addError('acronyms', e);
  if (wc.acronymErrors.length > 0) {
    const pts = Math.min(2.5, roundHalf(wc.acronymErrors.reduce((s, e) => s + (e.deduction || 0.5), 0)));
    addSummaryDeduction('acronyms', pts, `${wc.acronymErrors.length} acronym/abbreviation inconsistency(ies) detected.`);
    distributeCappedSectionReasons(
      wc.acronymErrors,
      pts,
      'Acronyms',
      'introduction',
      describeAcronymErrors,
      addSectionReason,
    );
  }

  for (const e of wc.consistencyErrors) addError('writing_consistency', e);
  for (const b of layer2.bioNamingErrors) {
    addError('writing_consistency', {
      location: `${b.section} (¶${b.paragraphIndex + 1})`,
      original: b.term,
      explanation: b.message,
      correction: b.rule === 'unitalicized_binomial' ? `*${b.term}*` : b.term.toLowerCase(),
      deduction: 0.5,
    });
  }
  const totalConsistencyRows = errorsByCategory.writing_consistency.length;
  if (totalConsistencyRows > 0) {
    const pts = Math.min(
      3,
      roundHalf(errorsByCategory.writing_consistency.reduce((s, e) => s + (e.deduction || 0.5), 0)),
    );
    addSummaryDeduction(
      'writing_consistency',
      pts,
      `${totalConsistencyRows} internal writing/formatting consistency error(s).`,
    );
    distributeCappedSectionReasons(
      errorsByCategory.writing_consistency,
      pts,
      'Writing consistency',
      'body',
      describeConsistencyErrors,
      addSectionReason,
    );
  }

  // --- Build concrete, truthful per-section "Good" (strengths) summaries ---
  // Short and specific: what the section contains (themes, Scripture, sources) rather than generic praise.
  const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const sectionText = (secId) => sectionParagraphs(secId).map((p) => p.text);
  const buildSectionStrengths = (secId) => {
    const st = sectionStats[secId];
    const reasons = sectionReasonMap[secId] || [];
    const hasQuoteIssue = reasons.some((r) => /quote/i.test(r.category));
    const hasProofIssue = reasons.some((r) => /spelling|acronym|consistency/i.test(r.category));
    const cleanNote = !hasQuoteIssue && !hasProofIssue
      ? 'Own words throughout; no typos or acronym slips found.'
      : !hasQuoteIssue
        ? 'Own words throughout (no direct quotes).'
        : !hasProofIssue
          ? 'No typos or acronym slips found.'
          : null;
    const sources = sourcesBySection[secId]?.size || 0;
    const strengths = [];

    if (secId === 'abstract') {
      if (st.present) {
        strengths.push(
          st.paragraphs === 1 ? `Single paragraph${st.words ? `, ~${st.words} words` : ''}.` : `${sizeNote(st)}.`,
        );
        if (cleanNote) strengths.push(cleanNote);
      }
    } else if (secId === 'introduction') {
      if (st.present) {
        strengths.push(`${sizeNote(st)}${st.paragraphs === 3 ? ' (inverted-pyramid length)' : ''}.`);
        if (sources > 0) strengths.push(`Background supported by ${plural(sources, 'source')}.`);
        if (cleanNote) strengths.push(cleanNote);
      }
    } else if (secId === 'body') {
      if (st.present) {
        if (themeHeadings.length >= 2) strengths.push(`Themes: ${themeHeadingsNote(themeHeadings)}.`);
        strengths.push(
          `${sizeNote(st)}${st.citations > 0 ? `; ${plural(st.citations, 'citation')} to ${plural(sources, 'source')}` : ''}.`,
        );
      }
      if (layer1.wordCountMeetsMin) {
        strengths.push(
          `Meets the ${config.minWords.toLocaleString()}-word minimum (${layer1.split.manuscriptWordCount.toLocaleString()} words).`,
        );
      }
      if (allInTextCitations.length > 0 && layer2.inTextErrors.length === 0) {
        strengths.push(`All ${allInTextCitations.length} in-text citations in Pechenik format.`);
      }
      if (st.present && !hasQuoteIssue) strengths.push('Own words throughout (no direct quotes).');
    } else if (secId === 'discussion') {
      if (st.present) {
        strengths.push(`${sizeNote(st)}.`);
        if (sectionText('discussion').some((t) => DISCUSSES_LIMITATIONS_REGEX.test(t))) {
          strengths.push('Addresses limitations and what research is still needed.');
        }
        if (cleanNote) strengths.push(cleanNote);
      }
    } else if (secId === 'faith_science') {
      if (st.present) {
        const scripture = scriptureRefsNote(sectionText('faith_science'), SCRIPTURE_BOOK_REGEX);
        if (scripture) strengths.push(`Draws on ${scripture}.`);
        else if (layer1.quotes.permittedBiblicalQuotes.length > 0) {
          strengths.push(`Quotes Scripture (${plural(layer1.quotes.permittedBiblicalQuotes.length, 'passage')}).`);
        }
        const noCliches = (stylometry?.faithCliches?.length || 0) === 0;
        strengths.push(`${sizeNote(st)}${noCliches ? '; specific reflection, no clichés flagged' : ''}.`);
      }
    } else if (secId === 'bibliography') {
      if (eligiblePeerReviewedCited >= config.minSources) {
        strengths.push(`${eligiblePeerReviewedCited}/${config.minSources} eligible peer-reviewed sources cited.`);
      }
      const primaryListed = refs.filter((r) => r.declaredType === 'primary').length;
      const reviewListed = refs.filter((r) => r.declaredType === 'review').length;
      const primaryMet = eligiblePrimaryCited >= config.minPrimary;
      if (layer2.hasExplicitTypeDistinction) {
        const method = refs.some((r) => r.typeFromHighlight) || layer2.highlightTypesUnresolved ? 'highlight color' : 'headings/labels';
        strengths.push(
          primaryListed + reviewListed > 0
            ? `${primaryListed} primary / ${reviewListed} review, marked by ${method}${primaryMet ? ` (min ${config.minPrimary} primary met)` : ''}.`
            : `Primary vs. review marked by ${method}.`,
        );
      } else if (primaryMet) {
        strengths.push(`${eligiblePrimaryCited}/${config.minPrimary} primary research articles.`);
      }
      if (refs.length > 0 && formatOnlyRefErrors.length === 0) {
        strengths.push('Every entry in Pechenik format.');
      }
      if (
        refs.length > 0 &&
        layer2.crossCheck.unusedReferences.length === 0 &&
        layer2.crossCheck.orphanCitations.length === 0 &&
        (layer2.duplicateReferences || []).length === 0
      ) {
        strengths.push('Every source is cited and every citation is listed.');
      }
      if (verifiedCount > 0 && fabricatedCount === 0 && mismatchCount === 0) {
        strengths.push(`${plural(verifiedCount, 'source')} verified via CrossRef/OpenAlex.`);
      }
    }

    return strengths;
  };

  // --- Map 14-row deduction summary + per-section reasons cleanly onto the 6 BIOS200 Master Rubric Sections (140 pts) ---
  const deductionSummary = DEDUCTION_SUMMARY_ROWS.map((r) => {
    const entry = deductionSummaryMap[r.id];
    return {
      id: r.id,
      category: r.label,
      rubricSectionId: r.rubricSectionId,
      points: entry.points,
      explanation: entry.notes.length > 0 ? entry.notes.join(' ') : 'No deduction.',
    };
  });

  const rubricScores = BIOS200_RUBRIC.map((sec) => {
    const reasons = sectionReasonMap[sec.id] || [];
    const rawDeducted = roundHalf(reasons.reduce((sum, r) => sum + r.points, 0));
    const deducted = Math.min(sec.maxPoints, rawDeducted);
    const earned = roundHalf(Math.max(0, sec.maxPoints - deducted));
    const missingPoints = roundHalf(Math.max(0, sec.maxPoints - earned));
    const strengths = buildSectionStrengths(sec.id);

    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      maxPoints: sec.maxPoints,
      earnedPoints: earned,
      missingPoints,
      rawDeductedPoints: rawDeducted,
      wasCapped: rawDeducted > sec.maxPoints,
      strengths,
      deductionReasons: reasons,
      rationale:
        deducted === 0
          ? 'No deterministic compliance, citation, or consistency deductions (run Gemini Deep Grade for content & scientific accuracy audit).'
          : `-${deducted} pt(s) deducted: ${reasons.map((r) => `${r.category} (-${r.points})`).join('; ')}.`,
    };
  });

  const totalScore = roundHalf(rubricScores.reduce((sum, s) => sum + s.earnedPoints, 0));
  const totalDeductions = roundHalf(TOTAL_RUBRIC_POINTS - totalScore);
  const grade = getLetterGrade(totalScore, TOTAL_RUBRIC_POINTS);

  // Build concise, personalized Canvas-ready single-paragraph student feedback (Section 7E)
  const firstName = (paper.studentName || 'Student').split(/\s+/)[0];
  const strengthPhrase = layer1.wordCountMeetsMin && layer1.sectionCheck.allPresent
    ? `you met the length requirement (${layer1.split.manuscriptWordCount.toLocaleString()} words) and included all required sections of the review`
    : layer1.quotes.permittedBiblicalQuotes.length > 0
      ? `you engaged thoughtfully with both the biological topic and Scripture in your integration section`
      : `you selected a clear, relevant biological focus and engaged with recent scientific literature`;

  const mainIssues = deductionSummary
    .filter((d) => d.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, 3)
    .map((d) => d.category.toLowerCase());

  const canvasParagraph =
    mainIssues.length === 0
      ? `${firstName}, strong work on this final review paper—${strengthPhrase}, and your manuscript adheres closely to Biola Pechenik citation style, source eligibility rules, and proofreading consistency. Keep up this careful attention to literature synthesis and scientific accuracy as you move forward in your biology coursework.`
      : `${firstName}, thank you for your work on this review paper—${strengthPhrase}. The main point deductions on this submission came from ${mainIssues.join(', ')}. Before future scientific writing submissions, double-check that every in-text citation and bibliography entry matches in author, year, and Pechenik formatting, verify that every listed source is real, peer-reviewed, and clearly labeled as primary research or review, and do a final proofreading pass for acronyms and formatting consistency. You have a solid biological foundation here, and tightening these technical details will make your scientific writing much stronger.`;

  // Flat legacy deductionBreakdown for compatibility with existing views
  const deductionBreakdown = deductionSummary
    .filter((d) => d.points > 0)
    .map((d) => ({
      id: d.id,
      category: d.category,
      rubricSection: BIOS200_RUBRIC.find((s) => s.id === d.rubricSectionId)?.title || d.rubricSectionId,
      rubricSectionId: d.rubricSectionId,
      points: d.points,
      explanation: d.explanation,
    }));

  return {
    source: 'deterministic_baseline',
    rubricScores,
    totalScore,
    totalDeductions,
    percentage: grade.pct,
    letterGrade: grade.letter,
    gradeLabel: grade.label,
    sourceCounts: {
      totalListed: refs.length,
      eligiblePeerReviewed: eligiblePeerReviewedCited,
      verified: verifiedCount,
      primary: eligiblePrimaryCited,
      review: eligibleReviewCited,
      withinTenYears: withinTenYearsCount,
      outOfDate: outOfDateCount,
      mismatched: mismatchCount,
      fabricated: fabricatedCount,
      unverifiable: unverifiableCount,
      duplicates: (layer2.duplicateReferences || []).length,
    },
    errorsByCategory,
    deductionSummary,
    deductionBreakdown,
    academicIntegrityFindings: layer1.quotes.scientificQuotes.map((q) => ({
      type: 'Scientific Direct Quote',
      passage: q.quote,
      source: q.associatedSource || 'Cited scientific source',
      section: q.section,
      explanation: 'Direct quotation from scientific source material; paraphrasing is required (Biblical quotes permitted in Faith & Science only).',
    })),
    scientificAccuracyFindings: [],
    aiSignalsAndQuestions: {
      reviewPriority: stylometry.reviewPriority,
      objectiveSignals: stylometry.signals.map((s) => `${s.category}: ${s.title} — ${s.evidence}`),
      verificationQuestions: stylometry.defaultVerificationQuestions,
    },
    studentFeedback: {
      canvasParagraph,
      majorStrengths: `You ${strengthPhrase}.`,
      highestPriorityRevisions:
        mainIssues.length > 0
          ? `Focus on addressing ${mainIssues.join(', ')}.`
          : 'Continue verifying mechanistic claims against primary studies.',
      encouragingClosing:
        'You have a solid foundation here—tightening citation accuracy and proofreading consistency will elevate your scientific writing.',
    },
  };
}

export function buildGeminiGradingPrompt(
  paper,
  layer1,
  layer2,
  verifications,
  stylometry,
  config,
  writingConsistency = null,
) {
  const abstractsBlock = layer2.references
    .map((ref) => {
      const v = verifications?.[ref.id];
      const status = v?.status || 'Not Verified';
      const citedCount = layer2.crossCheck.refUsageCounts[ref.id] || 0;
      const abstractText = v?.abstract
        ? v.abstract.slice(0, 1200)
        : '(Abstract unavailable from CrossRef/OpenAlex)';
      return [
        `[${ref.id}] ${ref.firstAuthorLast || 'Unknown'} (${ref.year || 'n.d.'}) | Declared: ${ref.declaredType} | Cited in-text: ${citedCount}x | Verification: ${status}${ref.isDuplicateDoi ? ' | DUPLICATE DOI' : ''}`,
        `Submitted: ${ref.raw}`,
        v?.verifiedRecord ? `Verified Record (${v.verifiedRecord.sourceApi}): ${v.verifiedRecord.title} (${v.verifiedRecord.journal}, ${v.verifiedRecord.year})` : '',
        v?.discrepancies?.length ? `Discrepancies: ${v.discrepancies.join(' ; ')}` : '',
        `Real Abstract: ${abstractText}`,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');

  const rubricSummary = BIOS200_RUBRIC.map(
    (s) =>
      `Section ${s.number}: ${s.title} (${s.maxPoints} pts) — ${s.criteria.map((c) => `${c.name} (${c.maxPoints})`).join('; ')}`,
  ).join('\n');

  const wcSummary = writingConsistency
    ? [
        `Spelling/Typos (${writingConsistency.spellingErrors.length}): ${writingConsistency.spellingErrors.slice(0, 8).map((e) => `${e.location}: "${e.original}" -> "${e.correction}"`).join(' ; ') || 'None'}`,
        `Acronym/Abbreviation Issues (${writingConsistency.acronymErrors.length}): ${writingConsistency.acronymErrors.slice(0, 8).map((e) => `${e.location}: ${e.explanation}`).join(' ; ') || 'None'}`,
        `Writing/Formatting Consistency (${writingConsistency.consistencyErrors.length}): ${writingConsistency.consistencyErrors.slice(0, 8).map((e) => `${e.location}: ${e.explanation}`).join(' ; ') || 'None'}`,
        `et al. Italicization Consistency: ${writingConsistency.etAlItalics?.checked ? (writingConsistency.etAlItalics.isAlternating ? 'ALTERNATES (DEDUCT)' : 'Consistent (NO DEDUCTION)') : 'Not inspectable from plain text'}`,
      ].join('\n- ')
    : 'Not run';

  return `You are a biology professor grading a sophomore-level BIOS 200 Final Review Paper (Biola University) using the BIOS 200 Master Rubric (140 pts) and the BIOS 200 – Final Review Paper Grading Instructions.

STRICT GRADING RULES & PHILOSOPHY:
1. Assignment Requirements: >= ${config.minWords} words excluding bibliography; >= ${config.minSources} VERIFIED, ELIGIBLE, PEER-REVIEWED sources published within ${config.recencyYears} years AND cited in-text; >= ${config.minPrimary} eligible primary research articles; >= ${config.minReviews} review articles; all 6 sections present; primary vs. review articles distinguished; every reference cited at least once; every in-text citation in bibliography.
2. Academic Integrity & Paraphrasing: Deduct for direct copying, near-verbatim duplication, or sentence-structure duplication with minor word swaps, EVEN IF CITED. Deduct for scientific direct quotations (Biblical quotations in Faith & Science Integration ARE permitted). Distinguish confirmed copying from suspected similarities. Do NOT penalize standard scientific terminology.
3. Pechenik Citation & Reference Style: List every individual error AND provide the corrected format. The same kind of mistake repeated throughout the in-text citations, or across bibliography entries, counts ONCE: deduct 1 point total for that kind of mistake (a mistake made only once is 0.5). EXCEPTION FOR *et al.* ITALICIZATION: consistently italicized (*et al.*) = NO deduction; consistently non-italicized (et al.) = NO deduction; alternating between italicized and non-italicized = DEDUCT; incorrect spelling/punctuation (et. al., et al, et. al) = DEDUCT.
4. Reference Authenticity: Only eligible, verified, peer-reviewed, non-duplicate sources cited in-text count toward minimums. Flag fabricated, mismatched, duplicate, review-misclassified-as-primary, and unverifiable references separately. Do not assume AI use without concrete evidence.
5. Scientific Accuracy & Interpretation: Compare student claims against fetched abstracts. Flag unsupported claims, incorrect attribution, misinterpreted results, correlation-as-causation errors, overgeneralization from animal/cell studies to humans, and biological mechanism errors. State what the student wrote, what the original source reported, and how to correct it.
6. Spelling, Typos, Acronyms & Internal Writing Consistency: Deduct for spelling/typo errors, misspelled scientific terms/author names, duplicated/omitted words, undefined/unused/alternating/repeatedly-defined acronyms, inconsistent US/UK spelling, inconsistent hyphenation, alternating *et al.* italics, and formatting inconsistencies. Do NOT deduct for minor awkward phrasing or lack of polished prose when science is accurate and clear.
7. Avoid double-penalizing the same underlying error across categories unless it independently violates multiple rubric criteria.

BIOS 200 MASTER RUBRIC (140 POINTS TOTAL):
${rubricSummary}
Grading Scale: A (90-100%, 126-140), B (80-89.5%, 112-125.5), C (70-79.5%, 98-111.5), D (50-69.5%, 70-97.5), Incomplete (0-49.5%, 0-69.5).

DETERMINISTIC AUDIT FINDINGS (LAYERS 1–3):
- Student Name: ${paper.studentName} | Paper Title: ${paper.paperTitle || 'Untitled'}
- Word Count (excl. bibliography): ${layer1.split.manuscriptWordCount} (Min: ${config.minWords})
- Missing Sections: ${layer1.sectionCheck.missingSections.length ? layer1.sectionCheck.missingSections.join(', ') : 'None'}
- Scientific Direct Quotes: ${layer1.quotes.scientificQuotes.length} | Permitted Biblical Quotes: ${layer1.quotes.permittedBiblicalQuotes.length}
- In-Text Pechenik Errors (${layer2.inTextErrors.length}): ${layer2.inTextErrors.slice(0, 12).map((e) => `${e.citationText}: ${e.message}`).join(' ; ') || 'None'}
- Reference List Errors (${layer2.referenceListErrors.length}): ${layer2.referenceListErrors.slice(0, 15).map((e) => `${e.refLabel || 'List'}: ${e.message}`).join(' ; ') || 'None'}
- Unused Refs: ${layer2.crossCheck.unusedReferences.map((r) => `${r.firstAuthorLast} (${r.year})`).join(', ') || 'None'} | Orphan Citations: ${layer2.crossCheck.orphanCitations.map((c) => c.fullParen).join(', ') || 'None'}
- ${wcSummary}
- Forensics & Human Review Signals (${stylometry.reviewPriority} Priority): ${stylometry.signals.map((s) => `${s.title}: ${s.evidence}`).join(' ; ') || 'None'}

VERIFIED REFERENCES & FETCHED REAL ABSTRACTS:
${abstractsBlock || '(No references parsed)'}

STUDENT MANUSCRIPT TEXT (EXCLUDING BIBLIOGRAPHY):
${layer1.split.manuscriptText.slice(0, 28000)}

Return ONLY valid JSON with this exact structure (for EVERY rubric section, keep "strengths" and "missing_points_reasons" ultra-brief for quick scanning — short phrases <= 12 words each, NO journal titles, article titles, or long quotes; put full citation/journal details in detailed_errors_by_category):
{
  "rubric_scores": {
    "sections": [
      { "section_id": "abstract", "section_title": "Abstract", "max_points": 20, "earned_points": 0, "strengths": ["Short phrase of what was done well"], "missing_points_reasons": ["Short reason (-X pts)"], "rationale": "..." },
      { "section_id": "introduction", "section_title": "Introduction", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "rationale": "..." },
      { "section_id": "body", "section_title": "Body Paragraphs: Themes 1 & 2", "max_points": 40, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "rationale": "..." },
      { "section_id": "discussion", "section_title": "Discussion / Conclusion", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "rationale": "..." },
      { "section_id": "faith_science", "section_title": "Faith & Science Integration", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "rationale": "..." },
      { "section_id": "bibliography", "section_title": "Bibliography", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "rationale": "..." }
    ],
    "total_score": 0,
    "letter_grade": "A"
  },
  "detailed_errors_by_category": {
    "academic_integrity": [{ "location": "...", "original": "...", "explanation": "...", "correction": "...", "deduction": 0 }],
    "scientific_quotations": [],
    "pechenik_intext": [],
    "pechenik_bibliography": [],
    "missing_duplicate_unused_refs": [],
    "fabricated_mismatched_refs": [],
    "scientific_accuracy": [{ "location": "...", "original": "...", "explanation": "What student wrote vs what source reported...", "correction": "...", "deduction": 0 }],
    "spelling_typos": [],
    "acronyms": [],
    "writing_consistency": [],
    "missing_requirements": []
  },
  "deduction_summary": [
    { "id": "word_count_sections", "points_deducted": 0, "explanation": "..." },
    { "id": "min_peer_sources", "points_deducted": 0, "explanation": "..." },
    { "id": "min_primary_sources", "points_deducted": 0, "explanation": "..." },
    { "id": "academic_integrity", "points_deducted": 0, "explanation": "..." },
    { "id": "scientific_quotations", "points_deducted": 0, "explanation": "..." },
    { "id": "pechenik_intext", "points_deducted": 0, "explanation": "..." },
    { "id": "pechenik_bibliography", "points_deducted": 0, "explanation": "..." },
    { "id": "reference_authenticity", "points_deducted": 0, "explanation": "..." },
    { "id": "unused_missing_refs", "points_deducted": 0, "explanation": "..." },
    { "id": "article_type_distinction", "points_deducted": 0, "explanation": "..." },
    { "id": "scientific_accuracy", "points_deducted": 0, "explanation": "..." },
    { "id": "spelling_typos", "points_deducted": 0, "explanation": "..." },
    { "id": "acronyms", "points_deducted": 0, "explanation": "..." },
    { "id": "writing_consistency", "points_deducted": 0, "explanation": "..." }
  ],
  "academic_integrity_findings": [
    { "type": "Confirmed Copying | Insufficient Paraphrasing | Scientific Direct Quote", "passage": "...", "source": "...", "section": "...", "explanation": "..." }
  ],
  "scientific_accuracy_findings": [
    { "claim_passage": "...", "cited_source": "...", "issue_type": "Unsupported Claim | Misinterpretation | Correlation as Causation | Overgeneralization | Incorrect Attribution", "explanation": "..." }
  ],
  "ai_signals_and_verification_questions": {
    "review_priority": "Low | Moderate | High",
    "involvement_tier": 1,
    "involvement_label": "Minimal / None Detected | Light / Localized Assistance Signals | Moderate / Hybrid AI or Paraphraser Signals | Extensive / Heavy AI Reliance Signals",
    "likely_usage_pattern": "e.g., Independent student draft, or Hybrid: AI-assisted summaries/paraphrasing with manual editing (never guess a specific brand like ChatGPT vs Claude and never output an AI percentage)",
    "extent_narrative": "2-3 sentence balanced assessment of how much AI involvement the concrete evidence suggests and in which sections, citing both concern signals and counter-signals.",
    "counter_signals": ["concrete counter-signal favoring human authorship"],
    "objective_signals": ["..."],
    "verification_questions": ["Q1", "Q2", "Q3", "Q4"]
  },
  "student_feedback": {
    "canvas_paragraph": "Single personalized, constructive, encouraging professor-voice paragraph ready to paste into Canvas.",
    "major_strengths": "...",
    "highest_priority_revisions": "...",
    "encouraging_closing": "..."
  }
}`;
}

export function buildGeminiRequestBody(promptText) {
  // IMPORTANT: Explicitly omit deprecated `temperature`, `top_p`, and `top_k` parameters.
  return {
    contents: [
      {
        role: 'user',
        parts: [{ text: promptText }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  };
}

function parseGeminiReasonEntry(item) {
  if (!item) return null;
  if (typeof item === 'object') {
    const explanation = String(item.explanation || item.reason || '').trim();
    if (!explanation) return null;
    const pts = Number(item.points ?? item.points_deducted);
    return {
      category: String(item.category || 'Rubric Deduction'),
      points: Number.isFinite(pts) && pts > 0 ? roundHalf(pts) : null,
      explanation,
    };
  }
  const text = String(item).trim();
  if (!text) return null;
  const ptsMatch = text.match(/\(\s*-?(\d+(?:\.\d+)?)\s*(?:pts?|points?)\s*\)\s*\.?$/i);
  const points = ptsMatch ? roundHalf(Number(ptsMatch[1])) : null;
  const cleaned = ptsMatch ? text.slice(0, ptsMatch.index).trim() : text;
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 38) {
    return {
      category: cleaned.slice(0, colonIdx).trim(),
      points,
      explanation: cleaned.slice(colonIdx + 1).trim(),
    };
  }
  return {
    category: 'Rubric Deduction',
    points,
    explanation: cleaned,
  };
}

export function normalizeGeminiResponse(rawJson, baseline) {
  // Normalize 14-row deduction summary first so section-level reason fallbacks stay aligned
  const gemSum = Array.isArray(rawJson?.deduction_summary) ? rawJson.deduction_summary : [];
  const deductionSummary = DEDUCTION_SUMMARY_ROWS.map((row) => {
    const match = gemSum.find((g) => g.id === row.id);
    const baseRow = baseline.deductionSummary?.find((b) => b.id === row.id);
    return {
      id: row.id,
      category: row.label,
      rubricSectionId: row.rubricSectionId,
      points: match ? roundHalf(Math.max(0, Number(match.points_deducted) || 0)) : baseRow?.points ?? 0,
      explanation: match?.explanation || baseRow?.explanation || 'No deduction.',
    };
  });

  const sectionsRaw = rawJson?.rubric_scores?.sections || [];
  const rubricScores = BIOS200_RUBRIC.map((sec) => {
    const baseSec = baseline.rubricScores.find((b) => b.sectionId === sec.id);
    const match = sectionsRaw.find(
      (s) => s.section_id === sec.id || (s.section_title || '').toLowerCase().includes(sec.id.split('_')[0]),
    );
    const earned = match
      ? roundHalf(Math.max(0, Math.min(sec.maxPoints, Number(match.earned_points) || 0)))
      : baseSec?.earnedPoints ?? sec.maxPoints;
    const missingPoints = roundHalf(Math.max(0, sec.maxPoints - earned));

    const gemStrengths = Array.isArray(match?.strengths)
      ? match.strengths.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    const strengths = gemStrengths.length > 0 ? gemStrengths : baseSec?.strengths || [];

    const gemReasons = Array.isArray(match?.missing_points_reasons)
      ? match.missing_points_reasons.map(parseGeminiReasonEntry).filter(Boolean)
      : [];

    let deductionReasons = gemReasons;
    if (missingPoints > 0 && deductionReasons.length === 0) {
      const matchedRows = deductionSummary
        .filter((d) => d.rubricSectionId === sec.id && d.points > 0)
        .map((d) => ({
          category: d.category,
          points: d.points,
          explanation: d.explanation,
        }));
      const matchedSum = roundHalf(matchedRows.reduce((s, r) => s + (r.points || 0), 0));
      deductionReasons = [...matchedRows];
      if (match?.rationale && (matchedRows.length === 0 || matchedSum < missingPoints)) {
        const rem = roundHalf(Math.max(0, missingPoints - matchedSum));
        deductionReasons.push({
          category: 'Rubric Evaluation',
          points: rem > 0 ? rem : missingPoints,
          explanation: match.rationale,
        });
      }
      if (deductionReasons.length === 0 && baseSec?.deductionReasons?.length > 0) {
        deductionReasons = baseSec.deductionReasons;
      }
    }

    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      maxPoints: sec.maxPoints,
      earnedPoints: earned,
      missingPoints,
      rawDeductedPoints: missingPoints,
      wasCapped: false,
      strengths,
      deductionReasons,
      rationale: match?.rationale || '',
    };
  });

  const totalScore = roundHalf(rubricScores.reduce((sum, s) => sum + s.earnedPoints, 0));
  const totalDeductions = roundHalf(TOTAL_RUBRIC_POINTS - totalScore);
  const grade = getLetterGrade(totalScore, TOTAL_RUBRIC_POINTS);

  // Merge Gemini's 11-category detailed error rows with baseline rows where Gemini omitted deterministic items
  const gemCats = rawJson?.detailed_errors_by_category || {};
  const errorsByCategory = {};
  for (const cat of ERROR_CATEGORIES) {
    const gemList = Array.isArray(gemCats[cat.id]) ? gemCats[cat.id] : [];
    const baseList = baseline.errorsByCategory?.[cat.id] || [];
    errorsByCategory[cat.id] =
      gemList.length > 0
        ? gemList.map((row) => ({
            location: row.location || 'Manuscript',
            original: row.original || '',
            explanation: row.explanation || '',
            correction: row.correction || '',
            deduction: roundHalf(Math.max(0, Number(row.deduction) || 0)),
          }))
        : baseList;
  }

  const deductionBreakdown = deductionSummary
    .filter((d) => d.points > 0)
    .map((d) => ({
      id: d.id,
      category: d.category,
      rubricSection: BIOS200_RUBRIC.find((s) => s.id === d.rubricSectionId)?.title || d.rubricSectionId,
      rubricSectionId: d.rubricSectionId,
      points: d.points,
      explanation: d.explanation,
    }));

  const integrityFindings = Array.isArray(rawJson?.academic_integrity_findings)
    ? rawJson.academic_integrity_findings.map((f) => ({
        type: f.type || 'Academic Integrity',
        passage: f.passage || '',
        source: f.source || 'Unspecified',
        section: f.section || 'Manuscript',
        explanation: f.explanation || '',
      }))
    : baseline.academicIntegrityFindings;

  const accuracyFindings = Array.isArray(rawJson?.scientific_accuracy_findings)
    ? rawJson.scientific_accuracy_findings.map((f) => ({
        claimPassage: f.claim_passage || '',
        citedSource: f.cited_source || 'Unspecified',
        issueType: f.issue_type || 'Scientific Accuracy',
        explanation: f.explanation || '',
      }))
    : [];

  const aiBlock = rawJson?.ai_signals_and_verification_questions || {};
  const fb = rawJson?.student_feedback || {};
  const fallbackCanvas = [fb.major_strengths, fb.highest_priority_revisions, fb.encouraging_closing]
    .filter(Boolean)
    .join(' ');

  return {
    ...baseline,
    source: 'gemini_full_grade',
    rubricScores,
    totalScore,
    totalDeductions,
    percentage: grade.pct,
    letterGrade: grade.letter,
    gradeLabel: grade.label,
    errorsByCategory,
    deductionSummary,
    deductionBreakdown,
    academicIntegrityFindings: integrityFindings,
    scientificAccuracyFindings: accuracyFindings,
    aiSignalsAndQuestions: {
      reviewPriority: aiBlock.review_priority || baseline.aiSignalsAndQuestions.reviewPriority,
      involvementTier:
        Number(aiBlock.involvement_tier) >= 1 && Number(aiBlock.involvement_tier) <= 4
          ? Number(aiBlock.involvement_tier)
          : null,
      involvementLabel: aiBlock.involvement_label || null,
      likelyUsagePattern: aiBlock.likely_usage_pattern || null,
      extentNarrative: aiBlock.extent_narrative || null,
      counterSignals: Array.isArray(aiBlock.counter_signals) ? aiBlock.counter_signals : null,
      objectiveSignals:
        Array.isArray(aiBlock.objective_signals) && aiBlock.objective_signals.length > 0
          ? aiBlock.objective_signals
          : baseline.aiSignalsAndQuestions.objectiveSignals,
      verificationQuestions:
        Array.isArray(aiBlock.verification_questions) && aiBlock.verification_questions.length > 0
          ? aiBlock.verification_questions.slice(0, 4)
          : baseline.aiSignalsAndQuestions.verificationQuestions,
    },
    studentFeedback: {
      canvasParagraph: fb.canvas_paragraph || fallbackCanvas || baseline.studentFeedback.canvasParagraph,
      majorStrengths: fb.major_strengths || baseline.studentFeedback.majorStrengths,
      highestPriorityRevisions:
        fb.highest_priority_revisions || baseline.studentFeedback.highestPriorityRevisions,
      encouragingClosing: fb.encouraging_closing || baseline.studentFeedback.encouragingClosing,
    },
  };
}

export async function runGeminiGrading(
  paper,
  layer1,
  layer2,
  verifications,
  stylometry,
  config,
  writingConsistency = null,
) {
  if (!config?.geminiApiKey?.trim()) {
    throw new Error('Please add your Gemini API key in Settings before running Full Rubric Grade.');
  }

  const baseline = computeDeterministicBaseline(
    paper,
    layer1,
    layer2,
    verifications,
    stylometry,
    config,
    writingConsistency,
  );
  const promptText = buildGeminiGradingPrompt(
    paper,
    layer1,
    layer2,
    verifications,
    stylometry,
    config,
    writingConsistency,
  );
  const body = buildGeminiRequestBody(promptText);
  const model = config.geminiModel || 'gemini-helium';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey.trim())}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let errDetail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      errDetail = errJson?.error?.message || errDetail;
    } catch {
      // ignore json parse error
    }
    throw new Error(`Gemini API request failed (${model}): ${errDetail}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API returned an empty response.');
  }

  const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleanedJson);
  return normalizeGeminiResponse(parsed, baseline);
}
