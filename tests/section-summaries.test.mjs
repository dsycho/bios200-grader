/**
 * Wording of the per-section "Good" and "Needs work" lists: grouped by kind, with counts and one example.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  tallyBy,
  formatTally,
  describeInTextErrors,
  describeBibErrors,
  describeSpellingErrors,
  acronymIssueShort,
  consistencyIssueShort,
  describeReferenceMismatches,
  themeHeadingsNote,
  scriptureRefsNote,
} from '../src/utils/sectionSummaries.js';
import { SCRIPTURE_BOOK_REGEX } from '../src/utils/complianceAndForensics.js';

test('Tallies list the most common kinds first and fold the rest into "+N more"', () => {
  const tally = tallyBy(['a', 'b', 'a', 'c', 'd', 'a', 'b'], (x) => x);
  assert.deepEqual(tally.map((t) => [t.label, t.count]), [['a', 3], ['b', 2], ['c', 1], ['d', 1]]);
  assert.equal(formatTally(tally), 'a ×3 · b ×2 · c (+1 more)');
});

test('In-text citation errors are grouped by kind with one concrete fix', () => {
  const errors = [
    { citationText: '(Atieh et al)', message: 'Missing publication year in "(Atieh et al)"; write "(Atieh et al., 2024)".', suggestedCorrection: '(Atieh et al., 2024)' },
    { rule: 'citation_after_period', citationText: '(Atieh et al)', message: "Citation sits after the sentence's period.", suggestedCorrection: '…specific claim (Author, Year).' },
    { citationText: '(Ashton et al)', message: 'Missing publication year in "(Ashton et al)".', suggestedCorrection: '(Ashton et al., 2023)' },
  ];
  assert.equal(
    describeInTextErrors(errors, (e) => e.suggestedCorrection),
    "3 errors: no year ×2 · after the sentence's period; repeats count once. e.g., (Atieh et al) → (Atieh et al., 2024)",
  );
});

test('Bibliography errors say when the same mistake repeats on every entry', () => {
  const msg = 'DOI is not formatted as an active URL (use "https://doi.org/..." instead of bare "doi:...").';
  assert.equal(
    describeBibErrors([{ message: msg }, { message: msg }, { message: msg }], 3),
    '3 errors: DOI not a https://doi.org link ×3 (same mistake on every entry, counted once).',
  );
  assert.equal(
    describeBibErrors([{ message: 'Uses "&" in author list.' }, { message: msg }], 5),
    '2 errors: "&" in author list · DOI not a https://doi.org link.',
  );
  assert.equal(
    describeBibErrors([{ message: 'Uses "&" in author list.' }, { message: msg }, { message: msg }], 5),
    '3 errors: DOI not a https://doi.org link ×2 · "&" in author list; repeats count once.',
  );
});

test('Spelling, acronym, and consistency issues get short names', () => {
  assert.equal(
    describeSpellingErrors([
      { original: '(Jahan-Milhan et al)', correction: '(Jahan-Mihan et al)' },
      { original: '(Jahan-Milhan et al)', correction: '(Jahan-Mihan et al)' },
    ]),
    '2 errors: "(Jahan-Milhan et al)" → "(Jahan-Mihan et al)" ×2.',
  );
  assert.equal(acronymIssueShort('Acronym "EPDS" is used 3 times without being defined at first mention.'), 'EPDS never defined');
  assert.equal(
    acronymIssueShort('Unnecessarily alternates between the full term "Postpartum depression" and its established abbreviation "PPD" after definition.'),
    'switches between PPD and "Postpartum depression"',
  );
  assert.equal(
    consistencyIssueShort('Inconsistent US/UK spelling: mixes "characterized" and "characterised" within the same paper.'),
    '"characterized" and "characterised"',
  );
  assert.equal(
    consistencyIssueShort('Near-verbatim duplicated paragraph (96% word overlap) repeated across two sections of the manuscript.'),
    'paragraph copied from another section',
  );
});

test('Reference mismatches are named plainly: wrong year, misspelled name, missing, never cited, same DOI', () => {
  const saccone = { id: 'ref-6', firstAuthorLast: 'Saccone', firstAuthorNorm: 'saccone', year: 2026 };
  const jahan = { id: 'ref-4', firstAuthorLast: 'Jahan-Mihan', firstAuthorNorm: 'jahan-mihan', year: 2024 };
  const su = { id: 'ref-9', firstAuthorLast: 'Su', firstAuthorNorm: 'su', year: 2019 };
  const cSaccone = { firstAuthor: 'Saccone', firstAuthorNorm: 'saccone', year: 2025 };
  const cSaccone2 = { ...cSaccone };
  const cJahan = { firstAuthor: 'Jahan-Milhan', firstAuthorNorm: 'jahan-milhan', year: null };
  const cJutte = { firstAuthor: 'Jütte', firstAuthorNorm: 'jutte', year: 2023 };
  const text = describeReferenceMismatches({
    unused: [saccone, jahan, su],
    orphans: [cSaccone, cSaccone2, cJahan, cJutte, { ...cJutte }],
    duplicates: [{ duplicateOfLabel: 'Chalmers (2021)', firstAuthorLast: 'Teychenne', year: 2021 }],
    pairs: [
      { cite: cSaccone, ref: saccone },
      { cite: cSaccone2, ref: saccone },
      { cite: cJahan, ref: jahan },
    ],
  });
  assert.equal(
    text,
    'Saccone: cited as 2025, listed as 2026 · "Jahan-Milhan" in text vs. "Jahan-Mihan" listed · not in bibliography: Jütte (2023) · never cited: Su (2019) · same DOI: Chalmers (2021) = Teychenne (2021).',
  );
});

test('"Good" details: theme names cut at a word, Scripture references listed once in order', () => {
  assert.equal(
    themeHeadingsNote([
      'Theme 1: Urban Runoff Is Linked to Lower Fungal Diversity in Garden Soil Samples',
      'Hormonal Markers',
    ]),
    '"Urban Runoff Is Linked to Lower Fungal…" · "Hormonal Markers"',
  );
  assert.equal(
    scriptureRefsNote(
      ['Genesis 2:15 reminds us of this.', 'Micah 6:8 tells us to walk humbly. Genesis 2:15 again.', 'Read 2 Timothy 1:7 and Proverbs 3:5–6.'],
      SCRIPTURE_BOOK_REGEX,
    ),
    'Genesis 2:15, Micah 6:8, 2 Timothy 1:7 (+1 more)',
  );
});
