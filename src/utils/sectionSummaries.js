/**
 * Short, glanceable wording for the per-section "Good" and "Needs work" lists.
 * Issues of the same kind are counted together ("no year ×8 · after the period ×8")
 * and one concrete example is shown, so a reader can see what went wrong without
 * opening the full error tables.
 */

// Cut at a word boundary when possible: "Urban Runoff Is Linked to Lower Fungal…"
const shorten = (text, max) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:—-]+$/, '')}…`;
};

/** Count items by label, most frequent first (ties keep first-seen order). */
export function tallyBy(items, labelOf) {
  const counts = new Map();
  for (const item of items) {
    const label = labelOf(item);
    if (!label) continue;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count], order) => ({ label, count, order }))
    .sort((a, b) => b.count - a.count || a.order - b.order);
}

/** "no year ×8 · after the period ×8 (+3 more)" */
export function formatTally(tally, maxKinds = 3) {
  const shown = tally.slice(0, maxKinds).map((t) => (t.count > 1 ? `${t.label} ×${t.count}` : t.label));
  const hidden = tally.slice(maxKinds).reduce((s, t) => s + t.count, 0);
  return `${shown.join(' · ')}${hidden > 0 ? ` (+${hidden} more)` : ''}`;
}

const countLabel = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

// --- In-text citations ---------------------------------------------------------------------------

export function inTextErrorKind(err) {
  const m = err.message || '';
  if (err.rule === 'citation_after_period') return "after the sentence's period";
  if (err.rule === 'clumped_or_trailing_citation') return 'bunched at paragraph end';
  if (/Drop the initials/i.test(m)) return 'initials in citation';
  if (/Missing publication year/i.test(m)) return 'no year';
  if (/Missing comma before publication year/i.test(m)) return 'no comma before year';
  if (/Missing period after "et al\."/i.test(m)) return '"et al" without period';
  if (/Misspelled "et al\." as "at al\."/i.test(m)) return '"at al." instead of "et al."';
  if (/Incorrect capitalization in "et al\."/i.test(m)) return '"et al." capitalized';
  if (/period after "et"/i.test(m)) return '"et." with a period';
  if (/comma before "et al\."/i.test(m)) return 'comma before "et al."';
  if (/"&"/.test(m)) return '"&" instead of "and"';
  if (/semicolons/i.test(m)) return 'commas between citations';
  if (/3 or more authors/i.test(m)) return 'needs "et al."';
  if (/Page numbers/i.test(m)) return 'page numbers';
  return shorten(m.split(/[;—]/)[0], 40);
}

/** "16 errors: no year ×8 · after the sentence's period ×8. e.g., (Atieh et al) → (Atieh et al., 2024)" */
export function describeInTextErrors(errors, suggestFix) {
  const tally = tallyBy(errors, inTextErrorKind);
  const example = errors
    .map((e) => ({ from: e.citationText || e.segment, to: suggestFix(e) }))
    .find((x) => x.from && x.to && x.to !== x.from && !/^(?:…|Format per|Place each)/.test(x.to));
  const repeated = tally.some((t) => t.count > 1) ? '; repeats count once' : '';
  return `${countLabel(errors.length, 'error')}: ${formatTally(tally)}${repeated}.${example ? ` e.g., ${shorten(example.from, 40)} → ${shorten(example.to, 45)}` : ''}`;
}

// --- Bibliography formatting ---------------------------------------------------------------------

export function bibErrorKind(message) {
  const m = message || '';
  if (/numbered/i.test(m)) return 'numbered entries';
  if (/APA-style parentheses around year/i.test(m)) return 'year in parentheses';
  if (/written APA-style/i.test(m)) return 'APA-style volume/pages';
  if (/Uses "&"/i.test(m)) return '"&" in author list';
  if (/Missing "and" before the final author/i.test(m)) return 'missing "and" before final author';
  if (/Uses "et al\."/i.test(m)) return '"et al." instead of all authors';
  if (/First name spelled out/i.test(m)) return 'first names spelled out';
  if (/initials-first/i.test(m)) return 'coauthor names initials-first';
  if (/Coauthor names don't match the published article/i.test(m)) return 'wrong coauthors';
  if (/DOI link doesn't open the article/i.test(m)) return 'link doesn\'t open the article';
  if (/^Missing link/i.test(m)) return 'no link';
  if (/Title Case/i.test(m)) return 'title in Title Case';
  if (/Species epithet capitalized|Capitalized species epithet/i.test(m)) return 'capitalized species epithet';
  if (/unabbreviated word|Mixes unabbreviated/i.test(m)) return 'mixed journal abbreviations';
  if (/Missing issue number/i.test(m)) return 'no issue number';
  if (/Missing volume/i.test(m)) return 'no volume/pages';
  if (/Missing space before bare DOI|not formatted as an active URL/i.test(m)) return 'DOI not a https://doi.org link';
  if (/hanging indent/i.test(m)) return 'no hanging indent';
  if (/Not alphabetized/i.test(m)) return 'not alphabetical';
  if (/Missing publication year/i.test(m)) return 'no year';
  if (/year is not formatted/i.test(m)) return 'year out of place';
  if (/Non-peer-reviewed|database/i.test(m)) return 'not a journal article';
  return shorten(m.split(/[;—(]/)[0], 40);
}

/** "11 errors: DOI not a https://doi.org link ×11 (same mistake on every entry, counted once)" */
export function describeBibErrors(errors, totalRefs = 0) {
  const tally = tallyBy(errors, (e) => bibErrorKind(e.message));
  const everyEntry = tally.length === 1 && totalRefs > 1 && tally[0].count === totalRefs;
  const repeated = tally.some((t) => t.count > 1);
  const note = everyEntry ? ' (same mistake on every entry, counted once)' : repeated ? '; repeats count once' : '';
  return `${countLabel(errors.length, 'error')}: ${formatTally(tally)}${note}.`;
}

// --- Spelling ------------------------------------------------------------------------------------

/** '2 errors: "(Jahan-Milhan et al)" → "(Jahan-Mihan et al)" ×2' */
export function describeSpellingErrors(errors) {
  const tally = tallyBy(errors, (e) => `"${shorten(e.original, 32)}" → "${shorten(e.correction, 32)}"`.replace(/" → " /, '" → "'));
  return `${countLabel(errors.length, 'error')}: ${formatTally(tally, 2)}.`;
}

// --- Acronyms ------------------------------------------------------------------------------------

export function acronymIssueShort(explanation) {
  const e = explanation || '';
  let m;
  if ((m = e.match(/Acronym "([^"]+)" is used \d+ times without being defined/))) return `${m[1]} never defined`;
  if ((m = e.match(/Bare acronym "([^"]+)" is used without introducing/))) return `${m[1]} never introduced after full term`;
  if ((m = e.match(/Acronym "([^"]+)" is used at .* before it is defined/))) return `${m[1]} used before it's defined`;
  if ((m = e.match(/Acronym "([^"]+)" is introduced at .* but never used/))) return `${m[1]} defined but never used`;
  if ((m = e.match(/Acronym "([^"]+)" is defined repeatedly/))) return `${m[1]} defined more than once`;
  if ((m = e.match(/alternates between the full term "([^"]+)" and its established abbreviation "([^"]+)"/)))
    return `switches between ${m[2]} and "${shorten(m[1], 28)}"`;
  if ((m = e.match(/Acronym "([^"]+)" is used (?:(\d+) times )?before "([^"]+)" is spelled out/)))
    return `${m[1]} used${m[2] ? ` ${m[2]}×` : ''} before "${shorten(m[3], 32)}" is spelled out (no "(${m[1]})")`;
  if ((m = e.match(/Acronym "([^"]+)" is used without definition after "([^"]+)" was written earlier/)))
    return `"${shorten(m[2], 32)}" written without "(${m[1]})", then ${m[1]} used`;
  if (/Writes "tumor necrosis factor-alpha" without/i.test(e)) return '"tumor necrosis factor-alpha" written without "(TNF-α)", then TNF-α used';
  if (/tumor necrosis factor/i.test(e)) return 'TNF-α written several ways';
  return shorten(e.replace(/\.$/, ''), 60);
}

export function describeAcronymErrors(errors) {
  const tally = tallyBy(errors, (e) => acronymIssueShort(e.explanation));
  return `${formatTally(tally)}.`;
}

// --- Writing & formatting consistency ------------------------------------------------------------

export function consistencyIssueShort(explanation) {
  const e = explanation || '';
  let m;
  if ((m = e.match(/US\/UK spelling: mixes "([^"]+)" and "([^"]+)"/))) return `"${m[1]}" and "${m[2]}"`;
  if ((m = e.match(/hyphenation .*\("([^"]+)" vs\. "([^"]+)"\)/))) return `"${m[1]}" and "${m[2]}"`;
  if ((m = e.match(/^Near-verbatim duplicated paragraphs: (\d+) paragraphs \(~(\d+) words\) repeated \((\d+)%/)))
    return `${m[1]} paragraphs (~${m[2]} words) repeated ${m[3]}% verbatim from earlier in the paper`;
  if ((m = e.match(/^Near-verbatim duplicated paragraph: a paragraph \(~(\d+) words\) repeated \((\d+)%/)))
    return `a paragraph (~${m[1]} words) repeated ${m[2]}% verbatim from earlier in the paper`;
  if (/duplicated paragraph/i.test(e)) return 'paragraph copied from another section';
  if (/straight and curly apostrophes/i.test(e)) return 'straight and curly apostrophes mixed';
  if (/ordinals/i.test(e)) return '"3rd" and "third" styles mixed';
  if (/italicization of "et al\."/i.test(e)) return '"et al." italics inconsistent';
  if (/species epithet/i.test(e)) return 'species epithet capitalized';
  if (/should be italicized|not italicized|unitalicized/i.test(e)) return 'species name not italicized';
  return shorten(e.split(/[:(—]/)[0].replace(/\.$/, ''), 50);
}

export function describeConsistencyErrors(errors) {
  return `${formatTally(tallyBy(errors, (e) => consistencyIssueShort(e.explanation)))}.`;
}

// --- "Good" details --------------------------------------------------------------------------------

/** Paragraph and word counts: "3 paragraphs, ~427 words" */
export function sizeNote(stats) {
  const paras = stats.paragraphs || 1;
  return `${countLabel(paras, 'paragraph')}${stats.words ? `, ~${stats.words.toLocaleString()} words` : ''}`;
}

/** Quoted theme headings, shortened: '"Urban Runoff Is Linked to Lower Fungal…" · "Hormonal Markers"' */
export function themeHeadingsNote(headings, max = 2) {
  const list = headings.slice(0, max).map((h) => `"${shorten(h.replace(/^theme\s*\d+\s*[:.—-]\s*/i, ''), 48)}"`);
  return list.join(' · ');
}

/** Distinct Scripture references in order of first use: "Genesis 2:15, Micah 6:8" */
export function scriptureRefsNote(texts, bookRegex, max = 3) {
  const re = new RegExp(bookRegex.source, 'gi');
  const seen = [];
  for (const t of texts) {
    for (const m of t.matchAll(re)) {
      const ref = m[0].replace(/\s+/g, ' ').replace(/\s*:\s*/, ':').trim();
      if (!seen.some((s) => s.toLowerCase() === ref.toLowerCase())) seen.push(ref);
    }
  }
  if (seen.length === 0) return '';
  return `${seen.slice(0, max).join(', ')}${seen.length > max ? ` (+${seen.length - max} more)` : ''}`;
}

/**
 * Unused / missing / duplicate references in plain words:
 * "Saccone: cited as 2025, listed as 2026 · not in bibliography: Jütte (2023), Knaur (2026) · never cited: Su (2019)"
 * `pairs` are orphan citations that clearly mean an unused entry (other year or misspelled surname).
 */
export function describeReferenceMismatches({ unused, orphans, duplicates, pairs }) {
  const parts = [];
  const pairedRefs = new Set(pairs.map((p) => p.ref));
  const pairedCites = new Set(pairs.map((p) => p.cite));
  const seenPairs = new Set();
  for (const { cite, ref } of pairs) {
    const key = `${ref.id}|${cite.firstAuthorNorm}|${cite.year}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    parts.push(
      cite.firstAuthorNorm === ref.firstAuthorNorm
        ? `${ref.firstAuthorLast}: cited as ${cite.year}, listed as ${ref.year}`
        : `"${cite.firstAuthor}" in text vs. "${ref.firstAuthorLast}" listed`,
    );
  }
  const missing = [
    ...new Map(
      orphans
        .filter((c) => !pairedCites.has(c))
        .map((c) => [`${c.firstAuthorNorm}|${c.year}`, `${c.firstAuthor}${c.year ? ` (${c.year})` : ''}`]),
    ).values(),
  ];
  if (missing.length > 0) parts.push(`not in bibliography: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` (+${missing.length - 3} more)` : ''}`);
  const neverCited = unused.filter((r) => !pairedRefs.has(r)).map((r) => `${r.firstAuthorLast || r.id} (${r.year || 'n.d.'})`);
  if (neverCited.length > 0) parts.push(`never cited: ${neverCited.slice(0, 3).join(', ')}${neverCited.length > 3 ? ` (+${neverCited.length - 3} more)` : ''}`);
  for (const d of duplicates.slice(0, 2)) parts.push(`same DOI: ${d.duplicateOfLabel} = ${d.firstAuthorLast} (${d.year || 'n.d.'})`);
  return `${parts.join(' · ')}.`;
}

export const DISCUSSES_LIMITATIONS_REGEX =
  /\blimitations?\b|\bfuture (?:research|studies|work)\b|\bfurther (?:research|studies|investigation)\b|\bmore research\b|\bremains? (?:unclear|unknown)\b/i;
