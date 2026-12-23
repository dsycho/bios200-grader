/**
 * Places each section deduction under the rubric sub-criterion it belongs to (BIOS200_RUBRIC criteria), so a
 * section reads like the rubric: "Scientific Voice & Originality (0/2, -2)".
 */

import { BIOS200_RUBRIC } from '../data/rubric.js';

// Deductions that belong to a section's mechanics criterion (or, in the Body, to voice: the Body has no other
// mechanics row besides citations)
const MECHANICS = /acronym|writing consistency|misspell|spelling|typo|grammar|format|consisten|mechanic|punctuation/i;
const CITATIONS = /citation|in-text|year mismatch|et al/i;
const VOICE = /originality|copying|patchwrit|verbatim|quote|quotation|prove|voice|tone|first[- ]person|informal/i;

// [category test, criterion id] per section, tried in order
const SECTION_RULES = {
  abstract: [
    [VOICE, 'abs_voice'],
    [CITATIONS, 'abs_mechanics'],
    [MECHANICS, 'abs_mechanics'],
    [/context|problem|focus|background/i, 'abs_context'],
    [/synthes|theme|conclusion/i, 'abs_synthesis'],
    [/uncertain|gap|significan/i, 'abs_uncertainty'],
  ],
  introduction: [
    [VOICE, 'intro_voice'],
    [CITATIONS, 'intro_flow'],
    [MECHANICS, 'intro_flow'],
    [/flow|structure|progression|pyramid/i, 'intro_flow'],
    [/paragraph\s*1|background|normal biology|misattribut/i, 'intro_p1'],
    [/paragraph\s*2|problem|gap/i, 'intro_p2'],
    [/paragraph\s*3|thesis|roadmap|question|preview|contradict/i, 'intro_p3'],
  ],
  body: [
    [CITATIONS, 'body_citations'],
    [VOICE, 'body_voice'],
    [MECHANICS, 'body_voice'],
    [/paragraphs?\s*a\b|claim|context/i, 'body_claims'],
    [/paragraphs?\s*c\b|synthes|analysis|thesis/i, 'body_synthesis'],
    [/paragraphs?\s*b\b|evidence|study|result|accura|misattribut|interpret/i, 'body_evidence'],
  ],
  discussion: [
    [VOICE, 'disc_voice'],
    [CITATIONS, 'disc_flow'],
    [MECHANICS, 'disc_flow'],
    [/flow|synthesis mechanics|duplicat|repeat/i, 'disc_flow'],
    [/limitation/i, 'disc_p2'],
    [/future|take-home/i, 'disc_p3'],
    [/integrat|thesis answer/i, 'disc_p1'],
  ],
  faith_science: [
    [/tone|originality|copying|voice/i, 'fs_depth'],
    [CITATIONS, 'fs_flow'],
    [MECHANICS, 'fs_flow'],
    [/flow|structur|align/i, 'fs_flow'],
    [/vocation|final integration/i, 'fs_vocation'],
    [/passage|scripture|framework/i, 'fs_passages'],
  ],
  bibliography: [
    [/unused|missing|duplicate|authentic|recency|source minimum|primary research minimum|source count|fabricat/i, 'bib_sources'],
    [/6c|mechanics|alphabet|hanging|primary vs\.? review|article[- ]type/i, 'bib_mechanics'],
    [/pechenik|format|doi|misspell|spelling|author/i, 'bib_pechenik'],
  ],
};

// The short row names the instructor's own reports use ("Paragraph 1 (4.0/5, -1.0)")
export const SUB_CRITERION_REPORT_NAMES = {
  abs_context: 'Context, Problem & Review Focus',
  abs_synthesis: 'Thematic Synthesis & Conclusion',
  abs_uncertainty: 'Uncertainty & Significance',
  abs_mechanics: 'Conciseness & Formatting Mechanics',
  abs_voice: 'Scientific Voice & Originality',
  intro_p1: 'Paragraph 1',
  intro_p2: 'Paragraph 2',
  intro_p3: 'Paragraph 3',
  intro_flow: 'Structural Progression & Mechanics',
  intro_voice: 'Scientific Voice & Originality',
  body_claims: 'Paragraphs A',
  body_evidence: 'Paragraphs B',
  body_synthesis: 'Paragraphs C',
  body_citations: 'Citation Mechanics',
  body_voice: 'Scientific Voice & Originality',
  disc_p1: 'Paragraph 1',
  disc_p2: 'Paragraph 2',
  disc_p3: 'Paragraph 3',
  disc_flow: 'Synthesis Mechanics & Narrative Flow',
  disc_voice: 'Scientific Voice & Integrity',
  fs_passages: 'Three Passages & 5-Step Framework',
  fs_vocation: 'Final Integration & Vocation',
  fs_flow: 'Structural Alignment & Flow',
  fs_depth: 'Tone & Originality',
  bib_sources: 'Source Count & Type',
  bib_pechenik: 'Pechenik Formatting',
  bib_mechanics: 'Article-Type & Mechanics',
};

// Spread over the whole section (a missing section or a word-count shortfall is not one criterion's fault)
const SPREAD = /missing required section|word count/i;

export function criterionForReason(sectionId, reason) {
  const sec = BIOS200_RUBRIC.find((s) => s.id === sectionId);
  if (!sec) return null;
  if (reason.criterionId && sec.criteria.some((c) => c.id === reason.criterionId)) return reason.criterionId;
  const text = `${reason.category || ''}`;
  for (const [re, id] of SECTION_RULES[sectionId] || []) if (re.test(text)) return id;
  const more = `${reason.category || ''} ${reason.explanation || ''}`;
  for (const [re, id] of SECTION_RULES[sectionId] || []) if (re.test(more)) return id;
  // Unplaced content judgments go to the section's largest criterion
  return [...sec.criteria].sort((a, b) => b.maxPoints - a.maxPoints)[0].id;
}

/**
 * Sub-criterion scores for one section: [{ id, name, maxPoints, earnedPoints, deducted, reasons }].
 * Each criterion loses at most its own points, so a section can never lose more than the rubric allows there.
 */
export function buildSubCriteria(sectionId, reasons = []) {
  const sec = BIOS200_RUBRIC.find((s) => s.id === sectionId);
  if (!sec) return [];
  const rows = sec.criteria.map((c) => ({ id: c.id, name: c.name, maxPoints: c.maxPoints, asked: 0, reasons: [] }));
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const spread = [];
  for (const r of reasons) {
    if (!(r.points > 0)) continue;
    if (SPREAD.test(r.category || '') && !r.criterionId) {
      spread.push(r);
      continue;
    }
    const row = byId[criterionForReason(sectionId, r)];
    row.asked += r.points;
    row.reasons.push(r);
  }
  for (const r of spread) {
    let left = r.points;
    for (const row of rows) {
      if (left <= 0) break;
      const room = Math.max(0, row.maxPoints - row.asked);
      const take = Math.min(room, left);
      if (take <= 0) continue;
      row.asked += take;
      left -= take;
      row.reasons.push({ ...r, points: take });
    }
  }
  return rows.map((row) => {
    const deducted = Math.round(Math.min(row.maxPoints, row.asked) * 2) / 2;
    return {
      id: row.id,
      name: SUB_CRITERION_REPORT_NAMES[row.id] || row.name,
      rubricName: row.name,
      maxPoints: row.maxPoints,
      earnedPoints: Math.round((row.maxPoints - deducted) * 2) / 2,
      deducted,
      capped: row.asked > row.maxPoints,
      reasons: row.reasons,
    };
  });
}

const pt = (n) => Number(n).toFixed(1);

/** "Scientific Voice & Originality (0.0/2, -2.0)" */
export function subCriterionLabel(c) {
  return `${c.name} (${pt(c.earnedPoints)}/${c.maxPoints}${c.deducted > 0 ? `, -${pt(c.deducted)}` : ''})`;
}

/** "All other Abstract criteria met (5/5, 6/6, 4/4, 2/2)." — the rows with nothing deducted */
export function otherCriteriaMetNote(sectionTitle, subCriteria = []) {
  const full = subCriteria.filter((c) => !(c.deducted > 0));
  if (full.length === 0) return '';
  const charged = subCriteria.length - full.length;
  const shortTitle = String(sectionTitle).split(/[:/]/)[0].trim();
  return `${charged > 0 ? 'All other' : 'All'} ${shortTitle} criteria met (${full.map((c) => `${c.maxPoints}/${c.maxPoints}`).join(', ')}).`;
}
