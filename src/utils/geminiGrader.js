/**
 * Layer 4b: Deterministic Baseline Rubric Scorer + Live Gemini REST API Deep Grader.
 * Aligned to the updated BIOS 200 – Final Review Paper Grading Instructions:
 * - Strict eligible source counting (verified + peer-reviewed + within recency + cited in-text, no duplicates)
 * - 11 structured error categories (Section 7C) with location, original, explanation, suggested correction, deduction
 * - 14-row Final Point Deduction Summary (Section 7D) avoiding double-penalties
 * - Single-paragraph Canvas-ready Student-Facing Feedback (Section 7E)
 * - Strictly omits deprecated `temperature`, `top_p`, and `top_k` parameters in Gemini API requests.
 */

import { buildSubCriteria, subCriterionLabel } from './subCriteria.js';
import {
  BIOS200_RUBRIC,
  TOTAL_RUBRIC_POINTS,
  getLetterGrade,
  resolveGradingStandard,
  sanitizeParagraphTerms,
} from '../data/rubric.js';
import { VERIFICATION_STATUS } from './sourceVerifier.js';
import { SCRIPTURE_BOOK_REGEX, scanAbstractWordSpans, scanTurnitinMatches } from './complianceAndForensics.js';
import { scanProveLanguage } from './writingConsistency.js';
import { runContentChecks } from './contentChecks.js';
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
  { id: 'pechenik_bibliography', label: 'Pechenik bibliography formatting (6b)', rubricSectionId: 'bibliography' },
  { id: 'bib_mechanics', label: 'Bibliography mechanics: alphabetization & hanging indents (6c)', rubricSectionId: 'bibliography' },
  { id: 'reference_authenticity', label: 'Reference authenticity and accuracy (6a)', rubricSectionId: 'bibliography' },
  { id: 'unused_missing_refs', label: 'Unused, missing, or duplicate references (6a)', rubricSectionId: 'bibliography' },
  { id: 'article_type_distinction', label: 'Research and review article distinction (6c — waived tip)', rubricSectionId: 'bibliography' },
  { id: 'scientific_accuracy', label: 'Scientific accuracy and interpretation', rubricSectionId: 'body' },
  { id: 'spelling_typos', label: 'Spelling and typographical errors (author surnames)', rubricSectionId: 'body' },
  { id: 'acronyms', label: 'Acronym and abbreviation inconsistencies', rubricSectionId: 'introduction' },
  { id: 'writing_consistency', label: 'Writing and formatting inconsistencies', rubricSectionId: 'body' },
];

function roundHalf(n) {
  return Math.round(n * 2) / 2;
}

export function formatSectionCanvasFeedback({
  sectionTitle,
  earnedPoints,
  maxPoints,
  strengths = [],
  deductionReasons = [],
  coachingTips = [],
  rationale = '',
  subCriteria = null,
}) {
  const deducted = roundHalf(Math.max(0, maxPoints - earnedPoints));
  const lines = [`${sectionTitle} (${earnedPoints} / ${maxPoints})`];

  const cleanStrengths = strengths.map((s) => sanitizeParagraphTerms(String(s || '').trim())).filter(Boolean);
  if (cleanStrengths.length > 0) {
    lines.push(`Strengths: ${cleanStrengths.join(' ')}`);
  }

  const charged = (subCriteria || []).filter((c) => c.deducted > 0);
  if (charged.length > 0 && deductionReasons.length > 0) {
    // Grouped by rubric sub-criterion: "Scientific Voice & Originality (0/2, -2):" then its deductions
    lines.push('Point Deductions:');
    for (const c of charged) {
      lines.push(`${subCriterionLabel(c)}:`);
      for (const r of c.reasons) {
        const ptsTag = r.points ? ` (-${r.points} pt${r.points === 1 ? '' : 's'})` : '';
        lines.push(`- ${sanitizeParagraphTerms(r.category || 'Deduction')}${ptsTag}: ${sanitizeParagraphTerms(r.explanation || '')}`);
      }
      if (c.capped) lines.push(`- (Capped at this criterion's ${c.maxPoints} pts.)`);
    }
  } else if (deductionReasons.length > 0) {
    lines.push('Point Deductions:');
    for (const r of deductionReasons) {
      const ptsTag = r.points ? ` (-${r.points} pt${r.points === 1 ? '' : 's'})` : '';
      lines.push(`- ${sanitizeParagraphTerms(r.category || 'Deduction')}${ptsTag}: ${sanitizeParagraphTerms(r.explanation || '')}`);
    }
  } else if (deducted > 0) {
    lines.push(`Point Deductions: -${deducted} pt${deducted === 1 ? '' : 's'}${rationale ? ` — ${sanitizeParagraphTerms(rationale)}` : ''}`);
  } else {
    lines.push('Point Deductions: None (0 pts deducted).');
  }

  const cleanTips = coachingTips.map((t) => sanitizeParagraphTerms(String(t || '').trim())).filter(Boolean);
  if (cleanTips.length > 0) {
    lines.push('No-Penalty Coaching Tips (0 pts):');
    for (const tip of cleanTips) {
      lines.push(`- ${tip}`);
    }
  } else {
    lines.push('No-Penalty Coaching Tips (0 pts): None.');
  }

  return sanitizeParagraphTerms(lines.join('\n'));
}

export function buildAllSectionsCanvasFeedback(rubricScores, totalScore, percentage, letterGrade) {
  const header = `Overall Score: ${totalScore} / ${TOTAL_RUBRIC_POINTS} (${percentage}% — ${letterGrade})`;
  const blocks = rubricScores.map((sec) => sec.canvasFeedback || formatSectionCanvasFeedback(sec));
  return sanitizeParagraphTerms([header, '', ...blocks].join('\n\n'));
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
    const secId = item.sectionId && item.sectionId !== 'header' ? item.sectionId : inferRubricSectionId(item.location || item.section, fallbackSectionId);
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
 * The same kind of mistake made several times counts once: -1 for the kind, -0.5 for a one-off mistake
 * (or kindMax[kind] when a kind is capped flat, e.g. systemic missing comma before year = -0.5 flat).
 */
function chargeRepeatsOnce(errors, kindOf, kindMax = {}) {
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
    const systemicPts = kindMax[kind] ?? 1;
    if (repeats === 1) return { deduction: 0.5, note: '' };
    return first
      ? { deduction: systemicPts, note: ` (Same mistake ${repeats} times; counted once.)` }
      : { deduction: 0, note: ' (Repeat; already counted.)' };
  });
  return {
    perError,
    total: Object.entries(counts).reduce((sum, [kind, n]) => sum + (n > 1 ? (kindMax[kind] ?? 1) : 0.5), 0),
    repeatedKinds: Object.values(counts).filter((n) => n > 1).length,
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
  if (/\bat\.?\s+al\.?/i.test(txt)) return txt.replace(/\bat\.?\s+al\.?/gi, 'et al.');
  if (/\b(?:Et\.?\s+al\.?|et\.?\s+Al\.?|ET\.?\s+AL\.?)/.test(txt)) return txt.replace(/\b[Ee][Tt]\.?\s+[Aa][Ll]\.?/g, 'et al.');
  if (/\bet\.?\s+al\b(?!\.)/i.test(txt)) return txt.replace(/\bet\.?\s+al\b/gi, 'et al.');
  if (/\bet\.\s+al\.?/i.test(txt)) return txt.replace(/\bet\.\s+al\.?/gi, 'et al.');
  if (/,\s*[ae]t\.?\s+al\.?/i.test(txt)) return txt.replace(/,\s*[ae]t\.?\s+al\.?/gi, ' et al.');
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
  if (/Uses "&"/i.test(message)) return 'Replace "&" with "and" before the final author.';
  if (/Missing "and" before the final author/i.test(message)) {
    return 'Insert "and" before the final author (e.g., "Last, F.M., and Last, F.M.").';
  }
  if (/Uses "et al\."/i.test(message)) return 'List all authors (Last, F.M., ...) instead of "et al." in the bibliography.';
  if (/First name spelled out/i.test(message)) return 'Use initials after each surname (e.g., Last, F.M.).';
  if (/initials-first/i.test(message)) return 'Write every author surname first: Last, F.M., Last, F.M., and Last, F.M.';
  if (/Title Case/i.test(message)) return 'Convert article title to Sentence case (capitalize only first word, subtitle first word, proper nouns, and acronyms).';
  if (/Species epithet capitalized|Capitalized species epithet/i.test(message)) return 'Lowercase the species epithet in Latin binomials (e.g., *Vibrio harveyi*, not *Vibrio Harveyi*).';
  if (/unabbreviated word|Mixes unabbreviated/i.test(message)) return 'Use a consistent journal-title convention across all bibliography entries (all abbreviated per Pechenik or all full titles).';
  if (/Missing space before bare DOI/i.test(message)) return 'Add a space and format the DOI as an active URL: https://doi.org/...';
  if (/Missing link|not formatted as an active URL/i.test(message)) return 'End the entry with the article\'s DOI (https://doi.org/...) or another link that opens it.';
  if (/Missing hanging indent/i.test(message)) return 'Apply a 0.5-inch hanging indent to every bibliography entry.';
  if (/Not alphabetized/i.test(message)) return `Move "${ref.firstAuthorLast}" into strict alphabetical order by first author's last name.`;
  if (/Duplicate DOI|same DOI/i.test(message)) return 'Open the DOI, keep the entry whose authors, year, and volume match it, and fix or remove the other.';
  if (/Non-peer-reviewed|HTML library database/i.test(message)) return 'Replace with a peer-reviewed journal article cited via standard Pechenik format + DOI.';
  return 'Format as: Last, F.M., and Last, F.M. Year. Sentence-case title. Abbrev. Journal Vol(Issue): Pages. https://doi.org/...';
}

/**
 * Computes deterministic baseline scores, all 11 error categories (7C),
 * the deduction summary (7D), and a Canvas-ready feedback paragraph (7E)
 * aligned to the locked BIOS 200 class grading standard.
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
  const std = resolveGradingStandard(config);
  const wc = writingConsistency || {
    spellingErrors: [],
    acronymErrors: [],
    consistencyErrors: [],
    styleTips: [],
    proveFindings: null,
    etAlItalics: { checked: false, isAlternating: false },
    totalIssues: 0,
  };

  // Always run the deterministic "prove"/"proved"/"proven" scanner even if writingConsistency wasn't passed
  const proveFindings = Array.isArray(wc.proveFindings)
    ? wc.proveFindings
    : scanProveLanguage(
        layer1.split.manuscriptParagraphs || [],
        layer1.sectionCheck.paragraphSections || {},
        layer1.quotes?.permittedBiblicalQuotes || [],
      );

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
  const addSummaryTip = (rowId, note) => {
    if (!deductionSummaryMap[rowId] || !note) return;
    deductionSummaryMap[rowId].notes.push(note);
  };

  const sectionReasonMap = {
    abstract: [],
    introduction: [],
    body: [],
    discussion: [],
    faith_science: [],
    bibliography: [],
  };
  // criterionId (optional): the rubric row this deduction belongs to, when the category alone doesn't say
  const addSectionReason = (sectionId, category, points, explanation, criterionId = null) => {
    const pts = roundHalf(Math.max(0, points));
    const target = sectionReasonMap[sectionId] ? sectionId : 'body';
    if (pts <= 0 || !explanation) return;
    sectionReasonMap[target].push({ category, points: pts, explanation, ...(criterionId ? { criterionId } : {}) });
  };

  const sectionCoachingTips = {
    abstract: [],
    introduction: [],
    body: [],
    discussion: [],
    faith_science: [],
    bibliography: [],
  };
  const addSectionTip = (sectionId, tipText) => {
    const clean = sanitizeParagraphTerms(String(tipText || '').replace(/^Tip\s*\(0\s*pts(?:,\s*waived)?\)\s*:\s*/i, '').trim());
    if (!clean) return;
    const target = sectionCoachingTips[sectionId] ? sectionId : 'body';
    if (!sectionCoachingTips[target].includes(clean)) {
      sectionCoachingTips[target].push(clean);
    }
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

  // --- Resolve year-mismatch & author-typo pairs cleanly (enforce anti-double-penalty) ---
  const refs = layer2.references;
  const fallbackYearMismatchPairs = [];
  const fallbackAuthorTypoPairs = [];
  if (!Array.isArray(layer2.crossCheck.yearMismatchPairs)) {
    for (const c of layer2.crossCheck.orphanCitations) {
      const r = layer2.crossCheck.unusedReferences.find((ref) => citationNearlyMatchesRef(c, ref));
      if (!r) continue;
      if (c.firstAuthorNorm === r.firstAuthorNorm) fallbackYearMismatchPairs.push({ citation: c, reference: r });
      else fallbackAuthorTypoPairs.push({ citation: c, reference: r });
    }
  }
  const yearMismatchPairs = layer2.crossCheck.yearMismatchPairs ?? fallbackYearMismatchPairs;
  const authorTypoPairs = layer2.crossCheck.authorTypoPairs ?? fallbackAuthorTypoPairs;
  const yearMismatchRefIds = new Set(yearMismatchPairs.map((p) => p.reference.id));
  const authorTypoRefIds = new Set(authorTypoPairs.map((p) => p.reference.id));
  const pairedCiteIds = new Set([
    ...yearMismatchPairs.map((p) => p.citation.id),
    ...authorTypoPairs.map((p) => p.citation.id),
  ]);
  const pairedRefIds = new Set([...yearMismatchRefIds, ...authorTypoRefIds]);

  const trulyUnusedReferences =
    layer2.crossCheck.trulyUnusedReferences ??
    layer2.crossCheck.unusedReferences.filter((r) => !pairedRefIds.has(r.id));
  const trulyOrphanCitations =
    layer2.crossCheck.trulyOrphanCitations ??
    layer2.crossCheck.orphanCitations.filter((c) => !pairedCiteIds.has(c.id));

  // --- Evaluate Source Eligibility strictly per locked runtime standard ---
  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - config.recencyYears;
  const borderlineGrace = std.waivers.borderlineRecencySources
    ? (std.pechenik.borderlineRecencyGraceYears ?? 1)
    : 0;
  const isBorderlineRecencyYear = (yr) =>
    Boolean(borderlineGrace > 0 && yr && yr < cutoffYear && yr >= cutoffYear - borderlineGrace);
  const isClearlyOutOfDateYear = (yr) => Boolean(yr && yr < cutoffYear - borderlineGrace);
  const hasRunVerification = Object.keys(verifications || {}).length > 0;
  // Article types are known from verification only for lookups that reached the services
  const hasReachedVerification = Object.values(verifications || {}).some((v) => v && !v.lookupFailed);

  let verifiedCount = 0;
  let outOfDateCount = 0;
  let borderlineOutOfDateCount = 0;
  let mismatchCount = 0;
  let fabricatedCount = 0;
  let unverifiableCount = 0;
  let nonPeerCount = 0;

  // Duplicate-DOI pairs: the entry whose own authors don't match the DOI's article is the copy. It is charged once,
  // as the duplicate (6a), never again as a mismatched source; the entry that verifies is the real source and counts.
  const duplicatePartner = new Map();
  for (const r of refs) {
    if (r.isDuplicateDoi && r.duplicateOfRefId) {
      duplicatePartner.set(r.id, r.duplicateOfRefId);
      duplicatePartner.set(r.duplicateOfRefId, r.id);
    }
  }
  const isBadStatus = (v) => v?.status === VERIFICATION_STATUS.MISMATCH || v?.status === VERIFICATION_STATUS.FABRICATED;
  const isGoodStatus = (v) => v?.status === VERIFICATION_STATUS.VERIFIED || v?.status === VERIFICATION_STATUS.OUT_OF_DATE;
  const isDuplicateCopy = (r) => {
    const partnerId = duplicatePartner.get(r.id);
    if (!partnerId) return false;
    const mine = verifications?.[r.id];
    const theirs = verifications?.[partnerId];
    if (isBadStatus(mine) && isGoodStatus(theirs)) return true;
    if (isGoodStatus(mine) && isBadStatus(theirs)) return false;
    return Boolean(r.isDuplicateDoi);
  };
  const mismatchChargedAsDuplicate = (r) => duplicatePartner.has(r.id) && isBadStatus(verifications?.[r.id]);

  for (const ref of refs) {
    const v = verifications?.[ref.id];
    const effYear = v?.verifiedRecord?.year || ref.year;
    if (ref.isNonPeerReviewedUrl) nonPeerCount += 1;
    if (v) {
      if (v.status === VERIFICATION_STATUS.VERIFIED) verifiedCount += 1;
      else if (v.status === VERIFICATION_STATUS.OUT_OF_DATE) {
        if (std.waivers.borderlineRecencySources && (v.isBorderlineRecency || isBorderlineRecencyYear(effYear))) {
          borderlineOutOfDateCount += 1;
        } else {
          outOfDateCount += 1;
        }
      } else if (mismatchChargedAsDuplicate(ref)) {
        // already the duplicate-DOI deduction
      } else if (v.status === VERIFICATION_STATUS.MISMATCH) mismatchCount += 1;
      else if (v.status === VERIFICATION_STATUS.FABRICATED) fabricatedCount += 1;
      else if (v.status === VERIFICATION_STATUS.UNVERIFIABLE) unverifiableCount += 1;
    } else if (isBorderlineRecencyYear(effYear)) {
      borderlineOutOfDateCount += 1;
    } else if (isClearlyOutOfDateYear(effYear)) {
      outOfDateCount += 1;
    }
  }

  // Anti-double-penalty: a year-mismatch pair or author-typo pair is STILL cited and NEVER dropped from 10-source minimum!
  const isRefEligibleAndCited = (r) => {
    if (r.isNonPeerReviewedUrl || isDuplicateCopy(r)) return false;
    const citedCount = layer2.crossCheck.refUsageCounts[r.id] || 0;
    const citedViaPair =
      (std.pechenik.antiDoubleCountingYearMismatch && yearMismatchRefIds.has(r.id)) ||
      (std.pechenik.antiDoubleCountingAuthorTypo && authorTypoRefIds.has(r.id));
    if (citedCount === 0 && !citedViaPair) return false;
    const v = verifications?.[r.id];
    const effYear = v?.verifiedRecord?.year || r.year;
    // A lookup that failed for network reasons is treated as not yet verified, never as an ineligible source
    if (hasRunVerification && !v?.lookupFailed) {
      if (v?.status === VERIFICATION_STATUS.VERIFIED) return true;
      if (
        v?.status === VERIFICATION_STATUS.OUT_OF_DATE &&
        std.waivers.borderlineRecencySources &&
        (v.isBorderlineRecency || isBorderlineRecencyYear(effYear))
      ) {
        return true;
      }
      return false;
    }
    return !effYear || effYear >= cutoffYear - borderlineGrace;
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
    if (isDuplicateCopy(r)) return false;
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
    const tier = std.scientificVoice.shortWordCountTiers.find((t) => deficit <= t.maxDeficit);
    const pts = Math.min(std.scientificVoice.shortWordCountCap, tier ? tier.deduction : 6);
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

  // --- Category 1 (Deterministic): Contextual Word-Span Originality vs. Fetched Abstracts ---
  const sourceAbstractFindings = scanAbstractWordSpans(
    layer1.split.manuscriptParagraphs || [],
    layer1.sectionCheck.paragraphSections || {},
    layer1.quotes || {},
    refs,
    verifications || {},
    config,
  );
  // A Turnitin similarity report shows its own matches: judge them by the same 10-word floor
  const turnitinFindings = scanTurnitinMatches(
    layer1.split.manuscriptParagraphs || [],
    layer1.sectionCheck.paragraphSections || {},
    layer1.quotes || {},
    paper.metadata?.turnitinMatches || [],
    config,
  );
  // The same spot found both ways counts once
  const abstractOverlapFindings = [
    ...turnitinFindings,
    ...sourceAbstractFindings.filter(
      (f) => !turnitinFindings.some((t) => t.paragraphIndex === f.paragraphIndex && f.startOffset < t.endOffset && f.endOffset > t.startOffset),
    ),
  ];
  // After Verify All: a sentence whose wording matches one source's abstract but whose citation names a different
  // source credits that result to the wrong study (e.g. one trial's numbers cited to an older review)
  const misattributions = findMisattributedResults(
    layer1.split.manuscriptParagraphs || [],
    layer1.sectionCheck.paragraphSections || {},
    sourceAbstractFindings,
    layer2.citations || [],
    layer2.crossCheck?.matchedPairs || [],
    refs,
  );
  for (const m of misattributions) {
    addError('scientific_accuracy', {
      location: `${m.section} (Paragraph ${m.paragraphIndex + 1})`,
      original: `"${m.sentence.slice(0, 160)}${m.sentence.length > 160 ? '…' : ''}"`,
      explanation: `Result credited to ${m.citedLabel}, but this wording comes from the abstract of ${m.sourceLabel} (${m.words} matching words).`,
      correction: `Cite ${m.sourceLabel} for this result, in your own words.`,
      deduction: 1,
    });
    addSectionReason(
      m.sectionId,
      'Misattributed result',
      1,
      `Paragraph ${m.paragraphIndex + 1}: the result is credited to ${m.citedLabel}, but its wording comes from the abstract of ${m.sourceLabel}.`,
      m.criterionId,
    );
  }
  if (misattributions.length > 0) {
    addSummaryDeduction(
      'scientific_accuracy',
      misattributions.length,
      `${misattributions.length} result(s) credited to the wrong source (wording matches another cited source's abstract).`,
    );
  }

  if (abstractOverlapFindings.length > 0) {
    const sectionVoiceBudget = std.originality.sectionVoiceCaps;
    const sectionUsed = {};
    const sectionItems = {};
    let totalIntegrityPts = 0;

    for (const f of abstractOverlapFindings) {
      const secId = inferRubricSectionId(f.section, 'body');
      const maxForSec = sectionVoiceBudget[secId] ?? 2;
      const used = sectionUsed[secId] || 0;
      const applied = roundHalf(Math.min(f.deduction, Math.max(0, maxForSec - used)));
      sectionUsed[secId] = roundHalf(used + applied);
      totalIntegrityPts = roundHalf(totalIntegrityPts + applied);
      if (!sectionItems[secId]) sectionItems[secId] = [];
      sectionItems[secId].push({ ...f, applied });

      const label =
        f.severity === 'verbatim'
          ? 'Verbatim copying'
          : f.severity === 'mirroring'
            ? 'Insufficient paraphrasing (mirrors the source sentence)'
            : 'Insufficient paraphrasing / patchwriting';
      const matchedWhere = f.source === 'turnitin' ? `highlighted as ${f.sourceLabel}` : `matching ${f.sourceLabel} abstract`;
      addError('academic_integrity', {
        location: `${f.section} (Paragraph ${f.paragraphIndex + 1})`,
        original: `"${f.passage}"`,
        explanation: f.isDefinition
          ? `Basic definition close to the source (0 pts until verified): ${matchedWhere}. Check the source text: -0.5 if it matches a cited article or uncited web/student wording.`
          : f.flagOnly
          ? `Close wording (0 pts): ${matchedWhere}.`
          : `${label} (${matchedWhere}).${f.integrityFlag ? ' Two or more sentences copied in a row: academic-integrity flag.' : ''}${applied < f.deduction ? ' (Capped at section Voice & Originality maximum.)' : ''}`,
        correction: 'Paraphrase completely in your own words and sentence structure, with no quotes outside Scripture.',
        deduction: applied,
        isTip: Boolean(f.flagOnly),
      });
      if (f.flagOnly) {
        addSectionTip(
          inferRubricSectionId(f.section, 'body'),
          f.isDefinition
            ? `Paragraph ${f.paragraphIndex + 1}: a definition close to ${f.sourceLabel} ("${f.passage.slice(0, 70)}${f.passage.length > 70 ? '…' : ''}") — define it completely in your own words and sentence structure (0 pts; instructor: verify the source).`
            : `Paragraph ${f.paragraphIndex + 1}: close to ${f.sourceLabel} ("${f.passage.slice(0, 70)}${f.passage.length > 70 ? '…' : ''}") — paraphrase completely in your own words and sentence structure (0 pts).`,
        );
      }
    }

    if (totalIntegrityPts > 0) {
      const verbatimCount = abstractOverlapFindings.filter((f) => f.severity === 'verbatim').length;
      const patchCount = abstractOverlapFindings.filter(
        (f) => (f.severity === 'patchwriting' || f.severity === 'mirroring') && !f.flagOnly,
      ).length;
      addSummaryDeduction(
        'academic_integrity',
        totalIntegrityPts,
        [
          verbatimCount ? `${verbatimCount} verbatim copied span(s)` : '',
          patchCount ? `${patchCount} insufficiently paraphrased span(s)` : '',
        ]
          .filter(Boolean)
          .join(', ') + '.',
      );

      for (const [secId, items] of Object.entries(sectionItems)) {
        const secPts = sectionUsed[secId] || 0;
        if (secPts <= 0) continue;
        const charged = items.filter((x) => x.applied > 0);
        const kindOf = (x) => (x.severity === 'verbatim' ? 'verbatim copying' : 'insufficient paraphrasing');
        const whereOf = (x) => (x.source === 'turnitin' ? `Turnitin match #${x.matchNumber}` : x.sourceLabel);
        addSectionReason(
          secId,
          'Originality / copying',
          secPts,
          charged
            .map(
              (x) =>
                `${kindOf(x)} (${whereOf(x)}: "${x.passage.slice(0, 60)}…")${x.integrityFlag ? ' — academic-integrity flag: 2+ sentences copied in a row' : ''}`,
            )
            .join(' · ') + '. Paraphrase completely in your own words and sentence structure, with no quotes outside Scripture.',
        );
      }
    }
  }

  // --- Category 2: Scientific Quotations (Biblical quotes permitted in Faith & Science!) ---
  if (layer1.quotes.scientificQuotes.length > 0) {
    const sciQuotes = layer1.quotes.scientificQuotes;
    const blockMinWords = std.scientificVoice.directQuoteBlockMinWords ?? 40;
    const blockMinSentences = std.scientificVoice.directQuoteBlockMinSentences ?? 3;
    const singleQuotePts = std.scientificVoice.directQuoteSingleSource ?? 0.5;
    const multiQuoteCap = std.scientificVoice.directQuoteMultiSourceCap ?? 1.0;
    const blockQuotePts = std.scientificVoice.directQuoteBlockDeduction ?? 2.0;

    const isExtendedBlockQuote = (q) =>
      (q.wordCount || 0) >= blockMinWords || (q.innerText && (q.innerText.match(/[.!?]+/g) || []).length >= blockMinSentences);
    const quoteSourceKey = (q) =>
      q.associatedSource
        ? q.associatedSource.toLowerCase().replace(/\s+/g, ' ').trim()
        : `para-${q.paragraphIndex}-${q.startOffset ?? 0}`;

    const hasBlockQuote = sciQuotes.some(isExtendedBlockQuote);
    const distinctSourceKeys = [...new Set(sciQuotes.map(quoteSourceKey))];
    const quotePts = hasBlockQuote
      ? blockQuotePts
      : distinctSourceKeys.length >= 2
        ? multiQuoteCap
        : singleQuotePts;

    let chargedBlock = false;
    const chargedSources = new Set();
    let remainingBudget = quotePts;

    for (const q of sciQuotes) {
      const key = quoteSourceKey(q);
      const isBlock = isExtendedBlockQuote(q);
      let rowDeduction = 0;
      let capNote = '';

      if (hasBlockQuote) {
        if (isBlock && !chargedBlock) {
          rowDeduction = blockQuotePts;
          chargedBlock = true;
          remainingBudget = 0;
          capNote = ` (Extended/disruptive block quote: -${blockQuotePts.toFixed(1)} cap.)`;
        } else {
          capNote = ` (Included in -${blockQuotePts.toFixed(1)} extended block quote cap.)`;
        }
      } else if (!chargedSources.has(key) && remainingBudget >= singleQuotePts) {
        rowDeduction = singleQuotePts;
        chargedSources.add(key);
        remainingBudget = roundHalf(remainingBudget - singleQuotePts);
        if (distinctSourceKeys.length >= 2 && chargedSources.size === 2) {
          capNote = ` (${distinctSourceKeys.length} distinct quoted sources; flat -${multiQuoteCap.toFixed(1)} cap.)`;
        }
      } else {
        capNote =
          distinctSourceKeys.length >= 2
            ? ` (Counted in flat -${multiQuoteCap.toFixed(1)} cap for 2+ distinct quoted sources.)`
            : ` (Same quoted source; counted once at -${singleQuotePts}.)`;
      }

      addError('scientific_quotations', {
        location: `${q.section} (Paragraph ${q.paragraphIndex + 1})`,
        original: q.quote,
        explanation: `Direct quotation from scientific source${q.associatedSource ? ` (${q.associatedSource})` : ''}; scientific direct quotations are not permitted (Biblical quotes in Faith & Science only).${capNote}`,
        correction: 'Paraphrase the finding completely in original scientific wording and cite the source.',
        deduction: rowDeduction,
      });
    }

    const quoteSummaryNote = hasBlockQuote
      ? `Extended/disruptive scientific block quotation (${sciQuotes.length} quote(s); -${blockQuotePts.toFixed(1)}).`
      : `${sciQuotes.length} direct scientific quotation(s) across ${distinctSourceKeys.length} distinct source(s) (${distinctSourceKeys.length >= 2 ? `-${multiQuoteCap.toFixed(1)} flat` : `-${singleQuotePts}`}).`;

    addSummaryDeduction('scientific_quotations', quotePts, quoteSummaryNote);
    distributeCappedSectionReasons(
      sciQuotes.map((q) => ({ ...q, deduction: singleQuotePts })),
      quotePts,
      'Scientific direct quotes',
      'body',
      (group) =>
        hasBlockQuote
          ? `Extended scientific block quote (${group.length} quote(s)) — must paraphrase.`
          : `${group.length} direct scientific quote(s) — must paraphrase.`,
      addSectionReason,
    );
  }

  // --- Category 7 (Deterministic): "prove" / "proved" / "proven" rule (single paper-wide cap) ---
  if (proveFindings.length > 0) {
    const proveSingle = std.scientificVoice.proveSingleDeduction ?? 0.5;
    const proveCap = std.scientificVoice.proveSystemicCap ?? 1.0;
    const provePts = proveFindings.length >= 2 ? proveCap : proveSingle;
    proveFindings.forEach((f, idx) => {
      const passageSnippet = f.excerpt || f.snippet || '';
      addError('scientific_accuracy', {
        location: f.location,
        original: passageSnippet ? `"${f.word}" — ${passageSnippet}` : `"${f.word}"`,
        explanation:
          idx === 0
            ? `Overstated certainty ("${f.word}") — scientific evidence supports, demonstrates, or suggests hypotheses rather than "proving" them.${proveFindings.length >= 2 ? ` (${proveFindings.length} occurrences across paper; single -${proveCap.toFixed(1)} paper-wide cap.)` : ''}`
            : `Overstated certainty ("${f.word}") (Repeat; already counted in -${proveCap.toFixed(1)} paper-wide cap.)`,
        correction: 'Replace with hedged scientific wording such as "supports," "suggests," "indicates," or "demonstrates."',
        deduction: idx === 0 ? provePts : 0,
      });
    });

    addSummaryDeduction(
      'scientific_accuracy',
      provePts,
      `Uses overstated "${proveFindings[0].word}" language (${proveFindings.length} occurrence${proveFindings.length === 1 ? '' : 's'}; single paper-wide cap -${provePts}).`,
    );
    const proveTargetSection = proveFindings.some((f) => inferRubricSectionId(f.section, 'body') === 'body')
      ? 'body'
      : inferRubricSectionId(proveFindings[0].section, 'body');
    addSectionReason(
      proveTargetSection,
      'Overstated "prove" language',
      provePts,
      `Uses "${proveFindings[0].word}" (${proveFindings.length}× across paper; paper-wide cap — science supports rather than proves).`,
    );
  }

  // --- Content checks: review question, concrete future study, primary-study detail ---
  for (const f of runContentChecks(layer1, layer2)) {
    if (f.note) addSectionTip(f.sectionId, f.explanation);
    else addSectionReason(f.sectionId, f.category, f.points, f.explanation, f.criterionId);
  }

  // --- Category 3: Pechenik In-Text Citation Errors + Year Mismatches (Body Citation Mechanics) ---
  // End-of-block / clumped citations inside cited blocks are waived (0 pts coaching tips only)
  for (const clumped of layer2.clumpedParagraphs || []) {
    const secId = inferRubricSectionId(clumped.section, 'body');
    addSectionTip(
      secId,
      `Paragraph ${clumped.paragraphIndex + 1}: Consider placing citations immediately after specific claims rather than only at the end of a paragraph block.`,
    );
  }

  // Each citation error counts in the section where it appears (a misplaced period in the Introduction is an
  // Introduction mechanics deduction); repeats of one mistake still count once across the paper.
  const inTextCap = std.pechenik.inTextCap ?? 4;
  const citationBySection = {};
  const chargeCitation = (secId, pts, err) => {
    if (!citationBySection[secId]) citationBySection[secId] = { pts: 0, errors: [], yearMismatches: [] };
    citationBySection[secId].pts = roundHalf(citationBySection[secId].pts + pts);
    if (err) citationBySection[secId].errors.push(err);
  };
  if (layer2.inTextErrors.length > 0) {
    const inTextCharges = chargeRepeatsOnce(layer2.inTextErrors, inTextErrorKind, {
      'no comma before year': std.pechenik.missingCommaBeforeYearCap ?? 0.5,
    });
    layer2.inTextErrors.forEach((err, i) => {
      addError('pechenik_intext', {
        location: `${err.section} (Paragraph ${err.paragraphIndex + 1})`,
        original: err.citationText || err.segment || '',
        explanation: `${err.message}${inTextCharges.perError[i].note}`,
        correction: suggestInTextCorrection(err),
        deduction: inTextCharges.perError[i].deduction,
      });
      chargeCitation(inferRubricSectionId(err.section, 'body'), inTextCharges.perError[i].deduction, err);
    });
    addSummaryDeduction(
      'pechenik_intext',
      Math.min(inTextCap, roundHalf(inTextCharges.total)),
      `${layer2.inTextErrors.length} in-text Pechenik formatting/placement error(s)${inTextCharges.repeatedKinds > 0 ? `; ${inTextCharges.repeatedKinds} repeated mistake(s) counted once` : ''}.`,
    );
  }

  // Year mismatches (in-text vs. Bibliography): -0.5 isolated / -1.0 flat systemic under Body Citation Mechanics
  // NEVER counted as an unused ref, orphan citation, or subtracted from the 10-source minimum!
  const uniqueYearMismatches = [];
  const seenYearMismatchKeys = new Set();
  for (const pair of yearMismatchPairs) {
    const key = `${pair.reference.id}|${pair.citation.year}`;
    if (seenYearMismatchKeys.has(key)) continue;
    seenYearMismatchKeys.add(key);
    uniqueYearMismatches.push(pair);
  }
  if (uniqueYearMismatches.length > 0) {
    const rawYmPts =
      uniqueYearMismatches.length >= 2
        ? (std.pechenik.yearMismatchSystemicCap ?? 1.0)
        : (std.pechenik.yearMismatchIsolatedDeduction ?? 0.5);
    const ymSection = inferRubricSectionId(uniqueYearMismatches[0].citation.section, 'body');
    const usedInSection = citationBySection[ymSection]?.pts || 0;
    const appliedYmPts = roundHalf(
      ymSection === 'body' ? Math.min(rawYmPts, Math.max(0, inTextCap - usedInSection)) : rawYmPts,
    );
    uniqueYearMismatches.forEach(({ citation: cit, reference: ref }, idx) => {
      addError('pechenik_intext', {
        location: `${cit.section} (Paragraph ${cit.paragraphIndex + 1})`,
        original: cit.fullParen,
        explanation: `Citation year mismatch: text cites ${cit.fullParen} while bibliography lists ${ref.firstAuthorLast} (${ref.year}).${uniqueYearMismatches.length >= 2 ? (idx === 0 ? ` (${uniqueYearMismatches.length} year mismatches; flat -${rawYmPts.toFixed(1)} systemic cap under Body Citation Mechanics.)` : ' (Repeat; already counted.)') : ''}`,
        correction: `Verify actual publication year and align both the in-text citation and bibliography entry (${ref.firstAuthorLast}, ${ref.year}).`,
        deduction: idx === 0 ? rawYmPts : 0,
      });
    });
    const ymListNote = uniqueYearMismatches
      .slice(0, 3)
      .map(({ citation: c, reference: r }) => `${r.firstAuthorLast}: cited as ${c.year}, listed as ${r.year}`)
      .join(' · ');
    if (appliedYmPts > 0) {
      addSummaryDeduction(
        'pechenik_intext',
        appliedYmPts,
        `${uniqueYearMismatches.length} in-text vs. bibliography year mismatch(es) (${rawYmPts >= 1 ? `-${rawYmPts.toFixed(1)} systemic` : `-${rawYmPts} isolated`}).`,
      );
      chargeCitation(ymSection, 0);
      citationBySection[ymSection].yearMismatch = { pts: appliedYmPts, note: `${ymListNote}.` };
    }
  }

  for (const [secId, entry] of Object.entries(citationBySection)) {
    const pts = secId === 'body' ? Math.min(inTextCap, entry.pts) : entry.pts;
    if (pts > 0 && entry.errors.length > 0) {
      addSectionReason(
        secId,
        secId === 'body' ? 'In-text citations' : 'Citation punctuation & placement',
        pts,
        describeInTextErrors(entry.errors, suggestInTextCorrection),
      );
    }
    if (entry.yearMismatch) addSectionReason(secId, 'Citation year mismatch', entry.yearMismatch.pts, entry.yearMismatch.note);
  }

  // --- Category 4: Pechenik Bibliography Formatting Errors (6b, cap -6) ---
  // Exclude Bib 6c mechanics (hanging_indent, alphabetization, article_type_distinction), duplicate_doi, and waived tips
  const formatOnlyRefErrors = [
    ...layer2.referenceListErrors.filter(
      (e) =>
        e.rule !== 'duplicate_doi' &&
        e.rule !== 'article_type_distinction' &&
        e.rule !== 'hanging_indent' &&
        e.rule !== 'alphabetization' &&
        !e.waived,
    ),
    // After Verify All: coauthors who aren't authors of the article the DOI points to (the lead author matched)
    ...refs
      .filter((r) => verifications?.[r.id]?.coauthorDiscrepancy)
      .map((r) => ({
        rule: 'coauthor_mismatch',
        refId: r.id,
        refLabel: `${r.firstAuthorLast || 'Entry'} (${r.year || 'n.d.'})`,
        message: verifications[r.id].coauthorDiscrepancy,
      })),
    // After Verify All: a DOI that doesn't open the article (the article itself was found by its title). In text read
    // from page pictures the DOI may only be misread, so there it is a note to check instead (below)
    ...refs
      .filter((r) => verifications?.[r.id]?.brokenLinkDiscrepancy && !layer1.readFromPictures)
      .map((r) => ({
        rule: 'broken_link',
        refId: r.id,
        refLabel: `${r.firstAuthorLast || 'Entry'} (${r.year || 'n.d.'})`,
        message: verifications[r.id].brokenLinkDiscrepancy,
      })),
  ];
  if (layer1.readFromPictures) {
    for (const r of refs.filter((x) => verifications?.[x.id]?.brokenLinkDiscrepancy)) {
      addSectionTip(
        'bibliography',
        `${r.firstAuthorLast || 'Entry'} (${r.year || 'n.d.'}): ${verifications[r.id].brokenLinkDiscrepancy} This copy was read from page pictures, so check the DOI on the original (0 pts unless it really is wrong).`,
      );
    }
  }
  // A web link instead of a DOI is accepted; the app can't open it, so the instructor is asked to
  for (const r of refs.filter((x) => x.otherLink)) {
    addSectionTip(
      'bibliography',
      `${r.firstAuthorLast || 'Entry'} (${r.year || 'n.d.'}) links to a web page instead of a DOI (0 pts): open ${r.otherLink} to confirm it leads to the article; if it doesn't, add a deduction under Pechenik Formatting.`,
    );
  }
  if (formatOnlyRefErrors.length > 0) {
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
    const bibFmtPts = Math.min(std.pechenik.bibFormatCap ?? 6, roundHalf(bibCharges.total));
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

  if (layer2.consistentFullJournalsWaived) {
    addSectionTip(
      'bibliography',
      'Journal titles are consistently spelled out in full (0 pts waiver); for strict Pechenik Ch. 5 style, you can abbreviate multi-word journal titles consistently.',
    );
  }

  // --- Bibliography 6c: Alphabetization & Hanging Indents (-3.0 Developing band; NOT in 6b) ---
  const bib6cErrors = layer2.referenceListErrors.filter(
    (e) => e.rule === 'hanging_indent' || e.rule === 'alphabetization',
  );
  const hasBib6cIssue =
    bib6cErrors.length > 0 ||
    Boolean(layer2.hasMissingHangingIndents) ||
    Boolean(layer2.hasAlphabetizationErrors);
  const bib6cPts = std.pechenik.bibMechanicsDevelopingDeduction ?? 3;
  if (hasBib6cIssue) {
    bib6cErrors.forEach((err, idx) => {
      const ref = refs.find((r) => r.id === err.refId) || {};
      addError('pechenik_bibliography', {
        location: err.refLabel ? `Bibliography (6c) — ${err.refLabel}` : 'Bibliography (6c)',
        original: ref.raw ? ref.raw.slice(0, 140) : err.refLabel || 'Reference list',
        explanation: `${err.message}${idx === 0 ? ` (Bibliography 6c Developing band: ${std.pechenik.bibMechanicsDevelopingScore.toFixed(1)}/6, -${bib6cPts.toFixed(1)} pts.)` : ` (Counted in Bibliography 6c -${bib6cPts.toFixed(1)} Developing band.)`}`,
        correction: err.suggestedCorrection || suggestRefCorrection(ref, err.message),
        deduction: idx === 0 ? bib6cPts : 0,
      });
    });
    const mechParts = [];
    if (layer2.hasMissingHangingIndents || bib6cErrors.some((e) => e.rule === 'hanging_indent')) {
      mechParts.push('missing hanging indents');
    }
    if (layer2.hasAlphabetizationErrors || bib6cErrors.some((e) => e.rule === 'alphabetization')) {
      mechParts.push('not in alphabetical order');
    }
    const mechDesc = `${mechParts.join(' and ')} (${std.pechenik.bibMechanicsDevelopingScore.toFixed(1)}/6 Developing band).`;
    addSummaryDeduction('bib_mechanics', bib6cPts, `Bibliography 6c mechanics: ${mechDesc}`);
    addSectionReason('bibliography', 'Bibliography mechanics (6c)', bib6cPts, mechDesc);
  }

  // Primary vs Review article distinction (Bib 6c): WAIVED (0 pts, comment-only tip)
  if (refs.length > 0 && !layer2.hasExplicitTypeDistinction) {
    if (std.waivers.primaryVsReviewTagging) {
      addError('missing_requirements', {
        location: 'Bibliography',
        original: 'Single ungrouped reference list',
        explanation: 'Tip (0 pts, waived): Primary research articles and review articles are not separated or labeled.',
        correction: 'Consider separating entries under "Primary Research Articles" and "Review Articles" headings (or labeling each type).',
        deduction: 0,
        isTip: true,
      });
      addSummaryTip(
        'article_type_distinction',
        'No deduction (waived — comment-only tip: consider separating or labeling Primary Research vs. Review Articles).',
      );
      addSectionTip(
        'bibliography',
        'Optional: Separate or label Primary Research Articles vs. Review Articles for easier reader scanning (0 pts, waived).',
      );
    } else {
      addError('missing_requirements', {
        location: 'Bibliography',
        original: 'Single ungrouped reference list',
        explanation: 'Primary research articles and review articles are not separated or labeled.',
        correction: 'Separate entries under "Primary Research Articles" and "Review Articles" headings (or label each type).',
        deduction: 2,
      });
      addSummaryDeduction('article_type_distinction', 2, 'Primary vs. review articles are not distinguished.');
      addSectionReason('bibliography', 'Primary vs. review distinction', 2, 'Primary and review articles are not separated or labeled.');
    }
  }

  // --- Category 5: Missing, Duplicate, or Unused References (Bib 6a: -2.0 each) ---
  // Note: Year mismatches are handled exclusively under Body Citation Mechanics above (anti-double-penalty).
  // Misspelled author surnames are deducted once (-0.5) under spelling_typos, with a 0-pt cross-reference note here.
  for (const { citation: orphan, reference: r } of authorTypoPairs) {
    if (!layer2.crossCheck.unusedReferences.some((u) => u.id === r.id)) continue;
    addError('missing_duplicate_unused_refs', {
      location: `Bibliography — ${r.firstAuthorLast || r.id} (${r.year || 'n.d.'})`,
      original: r.raw.slice(0, 140),
      explanation: `Cited under a misspelled name: text cites ${orphan.fullParen} but the bibliography lists ${r.firstAuthorLast}.`,
      correction: `Spell the author's name the same way in the text and the bibliography (${r.firstAuthorLast}).`,
      deduction: 0, // Already deducted once under misspelled author surname (-0.5)
    });
  }

  const missingUnusedPtsEach = std.pechenik.missingOrUnusedDeduction ?? 2;
  const dupDoiPtsEach = std.pechenik.duplicateDeduction ?? 2;

  for (const r of trulyUnusedReferences) {
    addError('missing_duplicate_unused_refs', {
      location: `Bibliography — ${r.firstAuthorLast || r.id} (${r.year || 'n.d.'})`,
      original: r.raw.slice(0, 140),
      explanation: 'Listed in the bibliography but never cited in the text of the paper.',
      correction: 'Cite this source in the paper where relevant or remove it from the bibliography.',
      deduction: missingUnusedPtsEach,
    });
  }

  // A source truly missing from the bibliography is deducted once (-2.0), however many times the text cites it
  const missingSourceKey = (c) => `${c.firstAuthorNorm}|${c.year ?? ''}`;
  const deductedMissingSources = new Set();
  for (const c of trulyOrphanCitations) {
    const isRepeatCitation = deductedMissingSources.has(missingSourceKey(c));
    deductedMissingSources.add(missingSourceKey(c));
    addError('missing_duplicate_unused_refs', {
      location: `${c.section} (Paragraph ${c.paragraphIndex + 1})`,
      original: c.fullParen,
      explanation: 'Cited in-text but has no corresponding entry in the bibliography.',
      correction: 'Add the complete Pechenik bibliography entry with active DOI, or correct the author/year.',
      deduction: isRepeatCitation ? 0 : missingUnusedPtsEach,
    });
  }

  for (const dup of layer2.duplicateReferences || []) {
    const dupTag = `${dup.firstAuthorLast} (${dup.year || 'n.d.'})`;
    addError('missing_duplicate_unused_refs', {
      location: `Bibliography — ${dup.duplicateOfLabel} / ${dupTag}`,
      original: dup.raw.slice(0, 140),
      explanation: `${dup.duplicateOfLabel} and ${dupTag} share DOI ${dup.doi}, so they count as one source. One of the two entries is duplicated or misattributed.`,
      correction: 'Open the DOI, keep the entry whose authors, year, and volume match it, and fix or remove the other.',
      deduction: dupDoiPtsEach,
    });
  }

  // Bibliography 6a (Source Count & Type, 8 pts): every 6a deduction draws on one 8-point budget
  let bib6aBudget = std.pechenik.sourceCountTypeCap ?? 8;
  const take6a = (pts) => {
    const taken = roundHalf(Math.min(pts, Math.max(0, bib6aBudget)));
    bib6aBudget = roundHalf(bib6aBudget - taken);
    return taken;
  };
  const capNote6a = (asked, taken) => (taken < asked ? ` (-${taken} applied: Source Count & Type is capped at ${std.pechenik.sourceCountTypeCap ?? 8} pts.)` : '');

  const unusedMissingPts =
    errorsByCategory.missing_duplicate_unused_refs.reduce((sum, e) => sum + (e.deduction || 0), 0);
  if (unusedMissingPts > 0) {
    const cappedUnusedPts = take6a(Math.min(std.pechenik.unusedMissingDuplicateCap ?? 8, unusedMissingPts));
    addSummaryDeduction(
      'unused_missing_refs',
      cappedUnusedPts,
      `${trulyUnusedReferences.length} unused ref(s), ${deductedMissingSources.size} source(s) cited but not in the bibliography${trulyOrphanCitations.length > deductedMissingSources.size ? ` (${trulyOrphanCitations.length} citations)` : ''}, ${(layer2.duplicateReferences || []).length} duplicate DOI(s) (-${missingUnusedPtsEach.toFixed(1)} each).`,
    );
    const mismatchNote = describeReferenceMismatches({
      unused: [...trulyUnusedReferences, ...authorTypoPairs.map((p) => p.reference).filter((r) => layer2.crossCheck.unusedReferences.some((u) => u.id === r.id))],
      orphans: [...trulyOrphanCitations, ...authorTypoPairs.map((p) => p.citation)],
      duplicates: layer2.duplicateReferences || [],
      pairs: authorTypoPairs.map((p) => ({ cite: p.citation, ref: p.reference })),
    });
    addSectionReason('bibliography', 'Unused / missing / duplicate refs', cappedUnusedPts, mismatchNote);
  }

  // --- Category 6: Fabricated, Mismatched, or Unverifiable References (Bib 6a) ---
  const fabPtsEach = std.pechenik.fabricatedDeduction ?? 2;
  const mismatchPtsEach = std.pechenik.mismatchedDeduction ?? 2;
  const oldPtsEach = std.pechenik.clearlyOutOfDateDeduction ?? 1;
  const nonPeerPtsEach = std.pechenik.nonPeerReviewedDeduction ?? 2;

  for (const ref of refs) {
    const v = verifications?.[ref.id];
    const refTag = `${ref.firstAuthorLast || ref.id} (${ref.year || 'n.d.'})`;
    const effYear = v?.verifiedRecord?.year || ref.year;
    if (!v) {
      if (isBorderlineRecencyYear(effYear)) {
        addError('fabricated_mismatched_refs', {
          location: `Bibliography — ${refTag}`,
          original: ref.raw.slice(0, 140),
          explanation: `Borderline recency tip (0 pts): Published in ${effYear}, right past the ${config.recencyYears}-year cutoff (${cutoffYear}). Still counted toward the ${config.minSources}-source minimum.`,
          correction: `Optional: consider updating to a source published in ${cutoffYear} or later.`,
          deduction: 0,
          isTip: true,
        });
        addSectionTip(
          'bibliography',
          `${refTag}: Published in ${effYear}, right near the ${config.recencyYears}-year cutoff (0 pts, still counted); consider updating to a newer source when available.`,
        );
      }
      continue;
    }
    if (mismatchChargedAsDuplicate(ref)) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `This entry's DOI belongs to another listed article, so it is charged once as the duplicate entry (6a): ${v.discrepancies?.join(' ') || v.summary}`,
        correction: 'Replace this entry with the source you actually used, with its own DOI.',
        deduction: 0,
      });
    } else if (v.status === VERIFICATION_STATUS.FABRICATED) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Confirmed Fabricated / Likely AI-Generated: ${v.summary}`,
        correction: 'Remove fabricated reference and replace with a verified, real peer-reviewed journal article.',
        deduction: fabPtsEach,
      });
    } else if (v.status === VERIFICATION_STATUS.MISMATCH) {
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: `Metadata Mismatch / Partially Fabricated: ${v.discrepancies?.join(' ') || v.summary}`,
        correction: v.verifiedRecord
          ? `Verify whether you meant: ${v.verifiedRecord.firstAuthorFamily} et al. (${v.verifiedRecord.year}). ${v.verifiedRecord.title}`
          : 'Cross-check exact authors, title, journal, year, and DOI against the publisher record.',
        deduction: mismatchPtsEach,
      });
    } else if (v.status === VERIFICATION_STATUS.OUT_OF_DATE) {
      const isBorderline = std.waivers.borderlineRecencySources && (v.isBorderlineRecency || isBorderlineRecencyYear(effYear));
      addError('fabricated_mismatched_refs', {
        location: `Bibliography — ${refTag}`,
        original: ref.raw.slice(0, 140),
        explanation: isBorderline
          ? `Borderline recency tip (0 pts): Published in ${effYear}, right past the ${config.recencyYears}-year cutoff (${cutoffYear}). Still counted toward the ${config.minSources}-source minimum.`
          : `Outside ${config.recencyYears}-year recency window (published in ${effYear}, before ${cutoffYear}).`,
        correction: isBorderline
          ? `Optional: consider updating to a source published in ${cutoffYear} or later.`
          : `Replace with a peer-reviewed source published in ${cutoffYear} or later.`,
        deduction: isBorderline ? 0 : oldPtsEach,
        isTip: isBorderline,
      });
      if (isBorderline) {
        addSectionTip(
          'bibliography',
          `${refTag}: Published in ${effYear}, right near the ${config.recencyYears}-year cutoff (0 pts, still counted); consider updating to a newer source when available.`,
        );
      }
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

  const authPts =
    fabricatedCount * fabPtsEach +
    mismatchCount * mismatchPtsEach +
    outOfDateCount * oldPtsEach +
    nonPeerCount * nonPeerPtsEach;
  if (authPts > 0) {
    const askedAuthPts = Math.min(std.pechenik.sourceAuthenticityCap ?? 8, authPts);
    const cappedAuthPts = take6a(askedAuthPts);
    const summaryNote =
      [
        fabricatedCount ? `${fabricatedCount} fabricated (-${fabPtsEach} each)` : '',
        mismatchCount ? `${mismatchCount} mismatched (-${mismatchPtsEach} each)` : '',
        outOfDateCount ? `${outOfDateCount} out-of-date (-${oldPtsEach} each)` : '',
        nonPeerCount ? `${nonPeerCount} non-peer-reviewed URL(s) (-${nonPeerPtsEach} each)` : '',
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
    const taken = take6a(pts);
    const note = `${eligiblePeerReviewedCited} of ${config.minSources} required eligible peer-reviewed sources.${capNote6a(pts, taken)}`;
    addSummaryDeduction('min_peer_sources', taken, note);
    addSectionReason('bibliography', 'Source minimum', taken, note);
  }

  // Highlight colors that can't be matched to primary/review leave the primary count to the instructor
  const primaryCountKnown = hasReachedVerification || (layer2.hasExplicitTypeDistinction && !layer2.highlightTypesUnresolved);
  if (eligiblePrimaryCited < config.minPrimary && refs.length > 0 && primaryCountKnown) {
    addError('missing_requirements', {
      location: 'Bibliography Primary Research Count',
      original: `${eligiblePrimaryCited} eligible cited primary research article(s)`,
      explanation: `Fewer than ${config.minPrimary} clearly verified/distinguished primary research articles cited in the paper.`,
      correction: `Cite at least ${config.minPrimary} eligible primary research studies.`,
      deduction: 2,
    });
    const taken = take6a(2);
    const note = `${eligiblePrimaryCited} of ${config.minPrimary} required primary research articles.${capNote6a(2, taken)}`;
    addSummaryDeduction('min_primary_sources', taken, note);
    addSectionReason('bibliography', 'Primary research minimum', taken, note);
  }

  // --- Categories 8, 9, 10: Spelling/Typos, Acronyms, Internal Writing & Formatting Consistency ---
  for (const e of wc.spellingErrors) {
    addError('spelling_typos', e);
    if ((e.deduction || 0) === 0 && e.isTip) {
      addSectionTip(inferRubricSectionId(e.location, 'body'), `${e.location}: ${e.explanation}`);
    }
  }
  const deductedSpelling = wc.spellingErrors.filter((e) => (e.deduction || 0) > 0);
  if (deductedSpelling.length > 0) {
    const pts =
      deductedSpelling.length >= 2
        ? (std.activeDeductions.misspelledAuthorSurnameSystemicCap ?? 1.0)
        : (std.activeDeductions.misspelledAuthorSurnameIsolated ?? 0.5);
    addSummaryDeduction(
      'spelling_typos',
      pts,
      `${deductedSpelling.length} misspelled author surname(s) (${pts >= 1 ? `-${pts.toFixed(1)} flat systemic` : `-${pts} isolated`}).`,
    );
    distributeCappedSectionReasons(
      deductedSpelling,
      pts,
      'Misspelled author surname',
      'body',
      describeSpellingErrors,
      addSectionReason,
    );
  }

  // Acronyms: -0.5 per distinct acronym error (undefined before first use, earlier full term -> bare acronym, or alternating)
  for (const e of wc.acronymErrors) addError('acronyms', e);
  const deductedAcronyms = wc.acronymErrors.filter((e) => (e.deduction || 0) > 0);
  if (deductedAcronyms.length > 0) {
    const pts = roundHalf(deductedAcronyms.reduce((s, e) => s + e.deduction, 0));
    addSummaryDeduction('acronyms', pts, `${deductedAcronyms.length} distinct acronym/abbreviation error(s) (-${std.scientificVoice.acronymErrorDeduction} each).`);
    distributeCappedSectionReasons(
      deductedAcronyms,
      pts,
      'Acronyms',
      'introduction',
      describeAcronymErrors,
      addSectionReason,
    );
  }

  // Writing consistency: keep -1.5 duplicated paragraphs, -1.0 alternating *et al.*, -0.5 binomial nomenclature; waive polish tips (0 pts)
  for (const e of wc.consistencyErrors) {
    addError('writing_consistency', e);
    if ((e.deduction || 0) === 0 && e.isTip) {
      addSectionTip(inferRubricSectionId(e.location, 'body'), e.explanation);
    }
  }
  const bioNomPts = std.activeDeductions.binomialNomenclatureDeduction ?? 0.5;
  for (const b of layer2.bioNamingErrors) {
    const isCommonNameTip = b.rule === 'capitalized_common_name';
    addError('writing_consistency', {
      location: `${b.section} (Paragraph ${b.paragraphIndex + 1})`,
      original: b.term,
      explanation: isCommonNameTip ? `Tip (0 pts): ${b.message}` : b.message,
      correction:
        b.suggestedCorrection ||
        (b.rule === 'unitalicized_binomial' ? `*${b.term}*` : b.term.toLowerCase()),
      deduction: isCommonNameTip ? 0 : bioNomPts,
      isTip: isCommonNameTip,
    });
    if (isCommonNameTip) {
      addSectionTip(
        inferRubricSectionId(b.section, 'body'),
        `Paragraph ${b.paragraphIndex + 1}: Lowercase common species name "${b.term}" mid-sentence.`,
      );
    }
  }
  const deductedConsistency = errorsByCategory.writing_consistency.filter((e) => (e.deduction || 0) > 0);
  if (deductedConsistency.length > 0) {
    const pts = Math.min(
      std.activeDeductions.writingConsistencyCap ?? 3,
      roundHalf(deductedConsistency.reduce((s, e) => s + e.deduction, 0)),
    );
    addSummaryDeduction(
      'writing_consistency',
      pts,
      `${deductedConsistency.length} internal writing/formatting consistency error(s).`,
    );
    distributeCappedSectionReasons(
      deductedConsistency,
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
    // Quotes or copied wording (a Turnitin match or a source-abstract overlap) both rule out "own words"
    const hasQuoteIssue = reasons.some((r) => /quote|originality|copying/i.test(r.category));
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
      if (refs.length > 0 && formatOnlyRefErrors.length === 0 && !hasBib6cIssue) {
        strengths.push('Every entry in Pechenik format.');
      }
      if (
        refs.length > 0 &&
        trulyUnusedReferences.length === 0 &&
        trulyOrphanCitations.length === 0 &&
        uniqueYearMismatches.length === 0 &&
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

  // --- Map deduction summary + per-section reasons cleanly onto the 6 BIOS200 Master Rubric Sections (140 pts) ---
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
    // Each rubric sub-criterion loses at most its own points
    const subCriteria = buildSubCriteria(sec.id, reasons);
    const deducted = Math.min(sec.maxPoints, roundHalf(subCriteria.reduce((sum, c) => sum + c.deducted, 0)));
    const earned = roundHalf(Math.max(0, sec.maxPoints - deducted));
    const missingPoints = roundHalf(Math.max(0, sec.maxPoints - earned));
    const strengths = buildSectionStrengths(sec.id);
    const coachingTips = sectionCoachingTips[sec.id] || [];
    const rationale =
      deducted === 0
        ? 'No deterministic compliance, citation, or consistency deductions (run Gemini Deep Grade for content & scientific accuracy audit).'
        : `-${deducted} pt(s) deducted: ${reasons.map((r) => `${r.category} (-${r.points})`).join('; ')}.`;
    const canvasFeedback = formatSectionCanvasFeedback({
      sectionTitle: sec.title,
      earnedPoints: earned,
      maxPoints: sec.maxPoints,
      strengths,
      deductionReasons: reasons,
      coachingTips,
      rationale,
      subCriteria,
    });

    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      maxPoints: sec.maxPoints,
      earnedPoints: earned,
      missingPoints,
      rawDeductedPoints: rawDeducted,
      wasCapped: rawDeducted > deducted,
      subCriteria,
      strengths,
      deductionReasons: reasons,
      coachingTips,
      rationale,
      canvasFeedback,
    };
  });

  const totalScore = roundHalf(rubricScores.reduce((sum, s) => sum + s.earnedPoints, 0));
  const totalDeductions = roundHalf(TOTAL_RUBRIC_POINTS - totalScore);
  const grade = getLetterGrade(totalScore, TOTAL_RUBRIC_POINTS);

  // Build concise, personalized Canvas-ready feedback (per-section + overall summary paragraph)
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

  const canvasParagraph = sanitizeParagraphTerms(
    mainIssues.length === 0
      ? `${firstName}, strong work on this final review paper—${strengthPhrase}, and your manuscript adheres closely to Biola Pechenik citation style, source eligibility rules, and proofreading consistency. Keep up this careful attention to literature synthesis and scientific accuracy as you move forward in your biology coursework.`
      : `${firstName}, thank you for your work on this review paper—${strengthPhrase}. The main point deductions on this submission came from ${mainIssues.join(', ')}. Before future scientific writing submissions, double-check that every in-text citation and bibliography entry matches in author, year, and Pechenik formatting, verify that every listed source is real and peer-reviewed, and do a final pass for acronyms and scientific terminology consistency. You have a solid biological foundation here, and tightening these technical details will make your scientific writing much stronger.`,
  );

  const sectionFeedback = rubricScores.map((s) => ({
    sectionId: s.sectionId,
    sectionTitle: s.sectionTitle,
    maxPoints: s.maxPoints,
    earnedPoints: s.earnedPoints,
    deductedPoints: s.missingPoints,
    coachingTips: s.coachingTips,
    text: s.canvasFeedback,
  }));
  const canvasAllSections = buildAllSectionsCanvasFeedback(rubricScores, totalScore, grade.pct, grade.letter);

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
    gradingStandardVersion: std.version,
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
      borderlineOutOfDate: borderlineOutOfDateCount,
      mismatched: mismatchCount,
      fabricated: fabricatedCount,
      unverifiable: unverifiableCount,
      duplicates: (layer2.duplicateReferences || []).length,
    },
    errorsByCategory,
    deductionSummary,
    deductionBreakdown,
    academicIntegrityFindings: [
      ...abstractOverlapFindings.map((f) => ({
        type: f.severity === 'verbatim'
          ? `Confirmed Copying (${std.originality.verbatimMinWords}+ non-technical words)`
          : f.isDefinition
            ? 'Basic Definition (0 pts until verified against the source; -0.5 if it matches a cited article or uncited web/student wording)'
            : f.flagOnly
            ? `Short Overlap (under ${std.originality.patchwritingMinWords} consecutive words, 0 pts)`
            : f.severity === 'mirroring'
              ? `Structural Mirroring (under ${std.originality.patchwritingMinWords} consecutive words, ${Math.round((std.originality.structuralMirroringShare ?? 0.75) * 100)}%+ of the passage matched)`
              : `Insufficient Paraphrasing / Patchwriting (${std.originality.patchwritingMinWords}–${std.originality.patchwritingMaxWords} words)`,
        passage: f.passage,
        source: f.sourceLabel,
        section: f.section,
        explanation:
          f.source === 'turnitin'
            ? `${f.nonTechnicalWords} non-technical words highlighted by Turnitin (${f.sourceLabel}), after excluding the bibliography, Scripture, citations, and technical/statistical terms.`
            : `${f.nonTechnicalWords} consecutive non-technical words match the fetched abstract of ${f.sourceLabel} (after excluding bibliographies, Scripture quotes, and technical/statistical boilerplate).`,
      })),
      ...layer1.quotes.scientificQuotes.map((q) => ({
        type: 'Scientific Direct Quote',
        passage: q.quote,
        source: q.associatedSource || 'Cited scientific source',
        section: q.section,
        explanation: 'Direct quotation from scientific source material; paraphrasing is required (Biblical quotes permitted in Faith & Science only).',
      })),
    ],
    scientificAccuracyFindings: proveFindings.map((f) => ({
      claimPassage: f.excerpt || f.snippet || `"${f.word}"`,
      citedSource: f.location,
      issueType: 'Overstated Certainty ("prove")',
      explanation: `Uses "${f.word}" — empirical studies support, suggest, or demonstrate hypotheses rather than proving them.`,
    })),
    aiSignalsAndQuestions: {
      reviewPriority: stylometry.reviewPriority,
      objectiveSignals: stylometry.signals.map((s) => `${s.category}: ${s.title} — ${s.evidence}`),
      verificationQuestions: stylometry.defaultVerificationQuestions,
    },
    studentFeedback: {
      canvasParagraph,
      canvasAllSections,
      sectionFeedback,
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
  const std = resolveGradingStandard(config);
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

  const proveFindings = Array.isArray(writingConsistency?.proveFindings)
    ? writingConsistency.proveFindings
    : scanProveLanguage(
        layer1.split.manuscriptParagraphs || [],
        layer1.sectionCheck.paragraphSections || {},
        layer1.quotes?.permittedBiblicalQuotes || [],
      );

  const abstractOverlapFindings = scanAbstractWordSpans(
    layer1.split.manuscriptParagraphs || [],
    layer1.sectionCheck.paragraphSections || {},
    layer1.quotes || {},
    layer2.references || [],
    verifications || {},
    config,
  );

  const wcSummary = writingConsistency
    ? [
        `Misspelled Author Surnames (${writingConsistency.spellingErrors.filter((e) => (e.deduction || 0) > 0).length}): ${writingConsistency.spellingErrors.filter((e) => (e.deduction || 0) > 0).slice(0, 8).map((e) => `${e.location}: "${e.original}" -> "${e.correction}"`).join(' ; ') || 'None'}`,
        `Acronym/Abbreviation Errors (${writingConsistency.acronymErrors.filter((e) => (e.deduction || 0) > 0).length}): ${writingConsistency.acronymErrors.filter((e) => (e.deduction || 0) > 0).slice(0, 8).map((e) => `${e.location}: ${e.explanation}`).join(' ; ') || 'None'}`,
        `Deducted Writing Consistency Issues (${writingConsistency.consistencyErrors.filter((e) => (e.deduction || 0) > 0).length}): ${writingConsistency.consistencyErrors.filter((e) => (e.deduction || 0) > 0).slice(0, 8).map((e) => `${e.location}: ${e.explanation}`).join(' ; ') || 'None'}`,
        `Overstated "prove"/"proved"/"proven" Occurrences (${proveFindings.length}): ${proveFindings.slice(0, 6).map((f) => `${f.location}: "${f.word}"`).join(' ; ') || 'None'}`,
        `Abstract Word-Span Overlaps >=${std.originality.floorWords} Non-Technical Words (${abstractOverlapFindings.length}): ${abstractOverlapFindings.slice(0, 6).map((f) => `${f.section} (Paragraph ${f.paragraphIndex + 1}) vs ${f.sourceLabel}: ${f.nonTechnicalWords} words (${f.severity})`).join(' ; ') || 'None'}`,
        `et al. Italicization Consistency: ${writingConsistency.etAlItalics?.checked ? (writingConsistency.etAlItalics.isAlternating ? `ALTERNATES (DEDUCT -${std.activeDeductions.alternatingEtAlItalicsDeduction.toFixed(1)})` : 'Consistent (NO DEDUCTION)') : 'Not inspectable from plain text'}`,
      ].join('\n- ')
    : [
        `Overstated "prove"/"proved"/"proven" Occurrences (${proveFindings.length}): ${proveFindings.slice(0, 6).map((f) => `${f.location}: "${f.word}"`).join(' ; ') || 'None'}`,
        `Abstract Word-Span Overlaps >=${std.originality.floorWords} Non-Technical Words (${abstractOverlapFindings.length}): ${abstractOverlapFindings.slice(0, 6).map((f) => `${f.section} (Paragraph ${f.paragraphIndex + 1}) vs ${f.sourceLabel}: ${f.nonTechnicalWords} words (${f.severity})`).join(' ; ') || 'None'}`,
      ].join('\n- ');

  const trulyUnused = layer2.crossCheck.trulyUnusedReferences ?? layer2.crossCheck.unusedReferences;
  const trulyOrphans = layer2.crossCheck.trulyOrphanCitations ?? layer2.crossCheck.orphanCitations;
  const yearMismatches = layer2.crossCheck.yearMismatchPairs ?? [];

  return `You are a biology professor grading a sophomore-level BIOS 200 Final Review Paper (Biola University) using the BIOS 200 Master Rubric (140 pts) and our locked BIOS 200 class grading standard ("clear, evident errors only—not looking for perfect writing, but improving and learning").

LOCKED BIOS 200 CLASS GRADING STANDARD & PHILOSOPHY (${std.version}):
1. Clear, Evident, Zero-Pushback Errors Only: Deduct ONLY for clear, evident, zero-pushback errors (objective rubric misses, factual/biological/methodological inaccuracies, verbatim copying, missing review questions/study designs). Treat writing polish, conversational tone, and minor phrasing slips as comment-only coaching tips (0 pts).
2. Assignment Requirements: >= ${config.minWords} words excluding bibliography; >= ${config.minSources} VERIFIED, ELIGIBLE, PEER-REVIEWED sources published within ${config.recencyYears} years AND cited in-text; >= ${config.minPrimary} eligible primary research articles; >= ${config.minReviews} review articles; all 6 sections present.
   - Primary vs. review distinction (Bibliography 6c): WAIVED (0 pts, comment-only tip — do NOT deduct for ungrouped/unlabeled lists).
   - Alphabetization & hanging indents (Bibliography 6c, NOT 6b): Missing hanging indents OR misalphabetization = -${std.pechenik.bibMechanicsDevelopingDeduction.toFixed(1)} (${std.pechenik.bibMechanicsDevelopingScore.toFixed(1)}/6 Developing band).
   - Borderline >10-year sources (e.g., 2016 papers in late 2026 / 1 year past cutoff): 0 pts (comment-only tip) — do NOT deduct -1.0 or drop them from the 10-source minimum.
   - Fabricated, duplicate, missing, or truly uncited sources (6a): -${std.pechenik.fabricatedDeduction.toFixed(1)} each.
3. Primary vs. Review Depth (Body Paragraphs B):
   - Apply 0 pts depth penalty to review papers (short/selective mentions are allowed as long as they are factually accurate).
   - Require detailed Study -> Result -> Meaning depth for ONLY at least ${std.scientificVoice.primaryDepthRequiredPerTheme} primary research articles per body theme (${std.scientificVoice.primaryDepthTotalRequired} total). Extra primary articles beyond ${std.scientificVoice.primaryDepthRequiredPerTheme} per theme receive 0 pts depth penalty.
   - Factual, biological, or methodological accuracy errors still deduct on any cited claim.
4. Introduction Extrapolation: Extrapolating from a source's Introduction/Background is allowed (0 pts, comment-only scope note).
5. Turnitin / Word-Similarity & Originality (Contextual 10-Word Floor, Context Over Raw %) & Scientific Direct Quotes:
   - Exclusions first: Set aside bibliographies, permitted Scripture quotes/references (in Faith & Science), standard technical/statistical terms, and generic biology definitions or boilerplate before judging copying.
   - <${std.originality.floorWords} consecutive non-technical words: 0 pts (incidental overlap or coaching note), unless the passage mirrors the source sentence's structure (${Math.round((std.originality.structuralMirroringShare ?? 0.75) * 100)}%+ of its words matched): -${std.originality.structuralMirroringDeduction ?? 0.5}.
   - Basic definitions of 10+ words: -0.5 only if the wording matches a cited article or uncited web/student phrasing; generic phrasing from a cited web source is 0 pts with a paraphrase tip.
   - 2+ consecutive copied sentences: also an academic-integrity flag.
   - Student-facing wording: never state the word thresholds; tell students to "paraphrase completely in your own words and sentence structure, with no quotes outside Scripture."
   - ${std.originality.patchwritingMinWords}–${std.originality.patchwritingMaxWords} consecutive non-technical words (insufficient paraphrasing / patchwriting, incl. borrowed metaphors): -${std.originality.patchwritingDeduction} per distinct instance.
   - ${std.originality.verbatimMinWords}+ consecutive non-technical words (verbatim sentence/passage copying): 0/2 on Scientific Voice & Originality (or -1.5 to -2.0 in Body sections, depending on severity/attribution).
   - Context over raw %: A higher raw Turnitin similarity index caused by reference lists, DOIs, or Scripture does NOT automatically trigger a penalty; conversely, a low overall percentage can still trigger a deduction if there is a clear, unquoted verbatim sentence or patchwriting span.
   - Scientific direct quotes (Biblical quotes in Faith & Science are EXEMPT): -${std.scientificVoice.directQuoteSingleSource} for 1 quoted source, -${std.scientificVoice.directQuoteMultiSourceCap.toFixed(1)} flat for 2+ distinct quoted sources, -${std.scientificVoice.directQuoteBlockDeduction.toFixed(1)} for extended/disruptive block quotes.
6. Scientific Accuracy & Overstated "prove" Language:
   - Compare student claims against fetched abstracts. Flag unsupported claims, incorrect attribution, misinterpreted results, correlation-as-causation errors, overgeneralization from animal/cell studies to humans, and biological mechanism errors. State what the student wrote, what the original source reported, and how to correct it.
   - "prove" / "proved" / "proven" rule (single paper-wide cap, excluding bibliographies and Scripture quotes): -${std.scientificVoice.proveSingleDeduction} for 1 occurrence, -${std.scientificVoice.proveSystemicCap.toFixed(1)} flat for 2+ occurrences across the entire paper (never double-deduct across sections).
7. Faith & Science Integration:
   - WAIVE (0 pts) formal literary-genre or historical-context commentary (comment-only tip).
   - KEEP (-${std.activeDeductions.faithVocationMissingDeduction.toFixed(1)} if missing) the binary check on forward-looking personal/vocational calling as a Christian student or future professional.
8. Pechenik Citation, Reference Style & Anti-Double-Penalty:
   - List every individual error AND provide the corrected format. Repeated mistakes of the same kind count once (-1.0 systemic, -0.5 isolated; cap -${std.pechenik.bibFormatCap} in Bib 6b, -${std.pechenik.inTextCap} in Body Citation Mechanics).
   - Year mismatches (in-text vs. Bibliography): -${std.pechenik.yearMismatchIsolatedDeduction} isolated / -${std.pechenik.yearMismatchSystemicCap.toFixed(1)} flat systemic under Body Citation Mechanics. NEVER count a year-mismatch pair as an unused reference, orphan citation, or subtract it from the 10-source minimum.
   - Bibliography 6b: Require "and" before the final author ("Last, F.M., and Last, F.M."). Waive unabbreviated multi-word journal titles (0 pts) when consistent across the bibliography. Keep -0.5/-1.0 for "et al." in bib, APA "&", Title Case titles, bare/inactive DOIs, missing vol/pages, wrong journal/year/pages, and capitalized species epithets (e.g., "Vibrio Harveyi").
   - *et al.* italicization exception: consistently italicized (*et al.*) or consistently plain (et al.) = 0 pts; alternating = -${std.activeDeductions.alternatingEtAlItalicsDeduction.toFixed(1)}; malformed ("et. al.", "et al") = deduct.
9. Waived Style/Polish Items (0 pts, comment-only tips ONLY) vs. Kept Consistency Deductions:
   - WAIVE (0 pts): prose spelling/typos, straight vs. curly apostrophes, US vs. UK spelling mixing, hyphenation mixing, ordinals ("3rd" vs. "third"), colon spacing after volume/issue, clumped/end-of-block citations within cited blocks, document page-numbering errors, and orphaned headings.
   - KEEP: -${std.activeDeductions.misspelledAuthorSurnameIsolated} for misspelled author surnames or corrupted reference authors; -${std.scientificVoice.acronymErrorDeduction} per distinct acronym error (undefined before first use, earlier full term without "(ACRONYM)" followed by bare acronym later, or alternating full term and acronym — NO penalty for defined-but-unused acronyms; Abstract vs. Introduction nuance: do NOT penalize an acronym for not being defined in the Abstract if it is defined in the Introduction, but deduct -0.5 if left undefined entering Body/Discussion); -${std.activeDeductions.duplicatedParagraphDeduction} for duplicated paragraphs/sections; -${std.activeDeductions.binomialNomenclatureDeduction} for binomial nomenclature capitalization/italicization errors.
10. Formatting in Feedback: ALWAYS spell out "Paragraph" / "Paragraphs" (NEVER abbreviate as "Para"). Clearly separate point deductions from no-penalty coaching tips (0 pts) for every section.
11. Avoid double-penalizing the same underlying error across categories unless it independently violates multiple rubric criteria.

BIOS 200 MASTER RUBRIC (140 POINTS TOTAL):
${rubricSummary}
Grading Scale: A (90-100%, 126-140), B (80-89.5%, 112-125.5), C (70-79.5%, 98-111.5), D (50-69.5%, 70-97.5), Incomplete (0-49.5%, 0-69.5).

DETERMINISTIC AUDIT FINDINGS (LAYERS 1–3):
- Student Name: ${paper.studentName} | Paper Title: ${paper.paperTitle || 'Untitled'}
- Word Count (excl. bibliography): ${layer1.split.manuscriptWordCount} (Min: ${config.minWords})
- Missing Sections: ${layer1.sectionCheck.missingSections.length ? layer1.sectionCheck.missingSections.join(', ') : 'None'}
- Scientific Direct Quotes: ${layer1.quotes.scientificQuotes.length} | Permitted Biblical Quotes: ${layer1.quotes.permittedBiblicalQuotes.length}
- In-Text Pechenik Errors (${layer2.inTextErrors.length}): ${layer2.inTextErrors.slice(0, 12).map((e) => `${e.citationText}: ${e.message}`).join(' ; ') || 'None'}
- Citation Year Mismatches (${yearMismatches.length}): ${yearMismatches.slice(0, 8).map((p) => `${p.reference.firstAuthorLast}: cited ${p.citation.year}, listed ${p.reference.year}`).join(' ; ') || 'None'}
- Reference List Errors (${layer2.referenceListErrors.filter((e) => !e.waived).length}): ${layer2.referenceListErrors.filter((e) => !e.waived).slice(0, 15).map((e) => `${e.refLabel || 'List'}: ${e.message}`).join(' ; ') || 'None'}
- Truly Unused Refs: ${trulyUnused.map((r) => `${r.firstAuthorLast} (${r.year})`).join(', ') || 'None'} | Truly Orphan Citations: ${trulyOrphans.map((c) => c.fullParen).join(', ') || 'None'}
- ${wcSummary}
- Forensics & Human Review Signals (${stylometry.reviewPriority} Priority): ${stylometry.signals.map((s) => `${s.title}: ${s.evidence}`).join(' ; ') || 'None'}

VERIFIED REFERENCES & FETCHED REAL ABSTRACTS:
${abstractsBlock || '(No references parsed)'}

STUDENT MANUSCRIPT TEXT (EXCLUDING BIBLIOGRAPHY):
${layer1.split.manuscriptText.slice(0, 120000)}

Return ONLY valid JSON with this exact structure (for EVERY rubric section, keep "strengths", "missing_points_reasons", and "coaching_tips" ultra-brief for quick scanning — short phrases <= 12 words each, NO journal titles, article titles, or long quotes; ALWAYS spell out "Paragraph"/"Paragraphs", never "Para"; strictly separate point deductions in "missing_points_reasons" from 0-pt "coaching_tips"; put full citation/journal details in detailed_errors_by_category):
{
  "rubric_scores": {
    "sections": [
      { "section_id": "abstract", "section_title": "Abstract", "max_points": 20, "earned_points": 0, "strengths": ["Short phrase of what was done well"], "missing_points_reasons": ["Short reason (-X pts)"], "coaching_tips": ["Optional 0-pt tip"], "rationale": "..." },
      { "section_id": "introduction", "section_title": "Introduction", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "coaching_tips": [], "rationale": "..." },
      { "section_id": "body", "section_title": "Body Paragraphs: Themes 1 & 2", "max_points": 40, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "coaching_tips": [], "rationale": "..." },
      { "section_id": "discussion", "section_title": "Discussion / Conclusion", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "coaching_tips": [], "rationale": "..." },
      { "section_id": "faith_science", "section_title": "Faith & Science Integration", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "coaching_tips": [], "rationale": "..." },
      { "section_id": "bibliography", "section_title": "Bibliography", "max_points": 20, "earned_points": 0, "strengths": ["..."], "missing_points_reasons": [], "coaching_tips": [], "rationale": "..." }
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
    { "id": "bib_mechanics", "points_deducted": 0, "explanation": "..." },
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
    "canvas_paragraph": "Single personalized, constructive, encouraging professor-voice paragraph ready to paste into Canvas. Always spell out Paragraph/Paragraphs (never Para).",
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
      ? match.strengths.map((s) => sanitizeParagraphTerms(String(s || '').trim())).filter(Boolean)
      : [];
    const strengths = gemStrengths.length > 0 ? gemStrengths : baseSec?.strengths || [];

    const gemReasons = Array.isArray(match?.missing_points_reasons)
      ? match.missing_points_reasons
          .map(parseGeminiReasonEntry)
          .filter(Boolean)
          .map((r) => ({
            ...r,
            category: sanitizeParagraphTerms(r.category),
            explanation: sanitizeParagraphTerms(r.explanation),
          }))
      : [];

    let deductionReasons = gemReasons;
    if (missingPoints > 0 && deductionReasons.length === 0) {
      const matchedRows = deductionSummary
        .filter((d) => d.rubricSectionId === sec.id && d.points > 0)
        .map((d) => ({
          category: d.category,
          points: d.points,
          explanation: sanitizeParagraphTerms(d.explanation),
        }));
      const matchedSum = roundHalf(matchedRows.reduce((s, r) => s + (r.points || 0), 0));
      deductionReasons = [...matchedRows];
      if (match?.rationale && (matchedRows.length === 0 || matchedSum < missingPoints)) {
        const rem = roundHalf(Math.max(0, missingPoints - matchedSum));
        deductionReasons.push({
          category: 'Rubric Evaluation',
          points: rem > 0 ? rem : missingPoints,
          explanation: sanitizeParagraphTerms(match.rationale),
        });
      }
      if (deductionReasons.length === 0 && baseSec?.deductionReasons?.length > 0) {
        deductionReasons = baseSec.deductionReasons;
      }
    }

    const gemTips = Array.isArray(match?.coaching_tips)
      ? match.coaching_tips.map((t) => sanitizeParagraphTerms(String(t || '').trim())).filter(Boolean)
      : [];
    const baseTips = Array.isArray(baseSec?.coachingTips) ? baseSec.coachingTips : [];
    const coachingTips = [...new Set([...gemTips, ...baseTips])];
    const rationale = sanitizeParagraphTerms(match?.rationale || '');
    // Gemini sets the section score; the sub-criteria only show where its deductions fall
    const subCriteria = buildSubCriteria(sec.id, deductionReasons);
    const canvasFeedback = formatSectionCanvasFeedback({
      sectionTitle: sec.title,
      earnedPoints: earned,
      maxPoints: sec.maxPoints,
      strengths,
      deductionReasons,
      coachingTips,
      rationale,
      subCriteria,
    });

    return {
      sectionId: sec.id,
      sectionTitle: sec.title,
      maxPoints: sec.maxPoints,
      earnedPoints: earned,
      missingPoints,
      rawDeductedPoints: missingPoints,
      wasCapped: false,
      subCriteria,
      strengths,
      deductionReasons,
      coachingTips,
      rationale,
      canvasFeedback,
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
            location: sanitizeParagraphTerms(row.location || 'Manuscript'),
            original: row.original || '',
            explanation: sanitizeParagraphTerms(row.explanation || ''),
            correction: sanitizeParagraphTerms(row.correction || ''),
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
      explanation: sanitizeParagraphTerms(d.explanation),
    }));

  const integrityFindings = Array.isArray(rawJson?.academic_integrity_findings)
    ? rawJson.academic_integrity_findings.map((f) => ({
        type: f.type || 'Academic Integrity',
        passage: f.passage || '',
        source: f.source || 'Unspecified',
        section: sanitizeParagraphTerms(f.section || 'Manuscript'),
        explanation: sanitizeParagraphTerms(f.explanation || ''),
      }))
    : baseline.academicIntegrityFindings;

  const accuracyFindings = Array.isArray(rawJson?.scientific_accuracy_findings)
    ? rawJson.scientific_accuracy_findings.map((f) => ({
        claimPassage: f.claim_passage || '',
        citedSource: sanitizeParagraphTerms(f.cited_source || 'Unspecified'),
        issueType: f.issue_type || 'Scientific Accuracy',
        explanation: sanitizeParagraphTerms(f.explanation || ''),
      }))
    : [];

  const aiBlock = rawJson?.ai_signals_and_verification_questions || {};
  const fb = rawJson?.student_feedback || {};
  const fallbackCanvas = [fb.major_strengths, fb.highest_priority_revisions, fb.encouraging_closing]
    .filter(Boolean)
    .join(' ');

  const sectionFeedback = rubricScores.map((s) => ({
    sectionId: s.sectionId,
    sectionTitle: s.sectionTitle,
    maxPoints: s.maxPoints,
    earnedPoints: s.earnedPoints,
    deductedPoints: s.missingPoints,
    coachingTips: s.coachingTips,
    text: s.canvasFeedback,
  }));
  const canvasAllSections = buildAllSectionsCanvasFeedback(rubricScores, totalScore, grade.pct, grade.letter);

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
      extentNarrative: aiBlock.extent_narrative ? sanitizeParagraphTerms(aiBlock.extent_narrative) : null,
      counterSignals: Array.isArray(aiBlock.counter_signals) ? aiBlock.counter_signals : null,
      objectiveSignals:
        Array.isArray(aiBlock.objective_signals) && aiBlock.objective_signals.length > 0
          ? aiBlock.objective_signals.map((s) => sanitizeParagraphTerms(String(s || '')))
          : baseline.aiSignalsAndQuestions.objectiveSignals,
      verificationQuestions:
        Array.isArray(aiBlock.verification_questions) && aiBlock.verification_questions.length > 0
          ? aiBlock.verification_questions.slice(0, 4)
          : baseline.aiSignalsAndQuestions.verificationQuestions,
    },
    studentFeedback: {
      canvasParagraph: sanitizeParagraphTerms(
        fb.canvas_paragraph || fallbackCanvas || baseline.studentFeedback.canvasParagraph,
      ),
      canvasAllSections,
      sectionFeedback,
      majorStrengths: sanitizeParagraphTerms(fb.major_strengths || baseline.studentFeedback.majorStrengths),
      highestPriorityRevisions: sanitizeParagraphTerms(
        fb.highest_priority_revisions || baseline.studentFeedback.highestPriorityRevisions,
      ),
      encouragingClosing: sanitizeParagraphTerms(
        fb.encouraging_closing || baseline.studentFeedback.encouragingClosing,
      ),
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

/**
 * Sentences whose wording matches one cited source's abstract (10+ non-technical words) while the sentence's own
 * citation names only other sources: the result is credited to the wrong study. Needs verified abstracts.
 * Returns [{ paragraphIndex, section, sectionId, criterionId, sentence, sourceLabel, citedLabel, words }].
 */
export function findMisattributedResults(paragraphs, paragraphSections, abstractFindings, citations, matchedPairs, refs) {
  const refById = new Map(refs.map((r) => [r.id, r]));
  const refOfCitation = new Map(matchedPairs.map((p) => [p.citationId, p.refId]));
  const label = (r) => `${r.firstAuthorLast}${(r.authorCount || 1) > 2 ? ' et al.' : ''} (${r.year || 'n.d.'})`;
  const out = [];
  const seen = new Set();
  for (const f of abstractFindings || []) {
    if (!f.sourceRefId || f.nonTechnicalWords < 10) continue;
    const para = paragraphs.find((p) => p.index === f.paragraphIndex);
    if (!para) continue;
    const text = para.text;
    // The sentence holding the passage
    const before = text.slice(0, f.startOffset);
    const startM = before.match(/.*[.!?]\s+(?=[A-Z(])/s);
    const sStart = startM ? startM[0].length : 0;
    const after = text.slice(f.endOffset);
    const endM = after.match(/[.!?](?=\s+[A-Z]|\s*$)/);
    const sEnd = endM ? f.endOffset + endM.index + 1 : text.length;
    const cited = citations
      .filter((c) => c.paragraphIndex === para.index && c.startOffset >= sStart && c.startOffset < sEnd)
      .map((c) => refOfCitation.get(c.id))
      .filter(Boolean);
    if (cited.length === 0 || cited.includes(f.sourceRefId)) continue;
    const key = `${para.index}:${sStart}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sectionId = inferRubricSectionId(paragraphSections[para.index] || f.section, 'body');
    if (sectionId === 'faith_science' || sectionId === 'bibliography') continue;
    // Which content row: the paragraph's place in its section (Paragraph 1/2/3), or Paragraphs B in the Body
    const sameSection = paragraphs.filter((p) => inferRubricSectionId(paragraphSections[p.index] || '', '') === sectionId && !p.isHeading);
    const nth = Math.max(0, sameSection.findIndex((p) => p.index === para.index));
    const criterionId =
      sectionId === 'body'
        ? 'body_evidence'
        : sectionId === 'introduction'
          ? ['intro_p1', 'intro_p2', 'intro_p3'][Math.min(2, nth)]
          : sectionId === 'discussion'
            ? ['disc_p1', 'disc_p2', 'disc_p3'][Math.min(2, nth)]
            : 'abs_synthesis';
    out.push({
      paragraphIndex: para.index,
      section: paragraphSections[para.index] || f.section,
      sectionId,
      criterionId,
      sentence: text.slice(sStart, sEnd).trim(),
      sourceLabel: label(refById.get(f.sourceRefId) || { firstAuthorLast: f.sourceLabel }),
      citedLabel: [...new Set(cited)].map((id) => label(refById.get(id) || {})).join(' and '),
      words: f.nonTechnicalWords,
    });
  }
  return out;
}
