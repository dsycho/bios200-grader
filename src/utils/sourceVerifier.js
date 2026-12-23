/**
 * Layer 3: Independent Source Verification via live CrossRef and OpenAlex REST APIs.
 * Rate-limited to max 3 concurrent requests directly from the browser.
 */

import { LOCKED_GRADING_STANDARD } from '../data/gradingStandard.js';

export const VERIFICATION_STATUS = {
  VERIFIED: 'Verified',
  OUT_OF_DATE: 'Verified — Out of Date',
  MISMATCH: 'Metadata Mismatch / Partially Fabricated',
  FABRICATED: 'Confirmed Fabricated / Likely AI-Generated',
  UNVERIFIABLE: 'Unverifiable (Manual Check Needed)',
  PENDING: 'Not Verified Yet',
};

export function stripJatsXml(rawAbstract) {
  if (!rawAbstract) return null;
  return rawAbstract
    .replace(/<jats:title>[\s\S]*?<\/jats:title>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return null;
  let maxPos = -1;
  for (const positions of Object.values(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (pos > maxPos) maxPos = pos;
    }
  }
  if (maxPos < 0) return null;

  const words = new Array(maxPos + 1);
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function tokenize(str) {
  return new Set(
    (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !['the', 'and', 'for', 'from', 'with', 'that', 'this', 'into', 'via'].includes(w)),
  );
}

export function titleSimilarity(a, b) {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const w of setA) {
    if (setB.has(w)) overlap += 1;
  }
  const union = setA.size + setB.size - overlap;
  return union > 0 ? overlap / union : 0;
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/**
 * Coauthors listed in the bibliography who are not authors of the article the DOI points to (the first author
 * already matched): "Listed coauthors Hall and Moss are not authors of this article; it lists Usui and Ito."
 * A one-letter slip in a long name is a spelling issue, not a wrong person, and is left alone.
 * Returns the message, or null.
 */
export function findCoauthorDiscrepancy(ref, record) {
  const listed = (ref?.allAuthorSurnames || []).slice(1).filter((n) => n && !/^et$|^al\.?$/i.test(n));
  const indexed = (record?.authors || []).map((a) => a.family).filter(Boolean);
  if (listed.length === 0 || indexed.length < 2) return null;
  const norm = indexed.map(normalizeSurname);
  const close = (a, b) => a === b || (a.length > 4 && b.length > 4 && editDistance(a, b) <= 1);
  const wrong = listed.filter((n) => !norm.some((r) => close(normalizeSurname(n), r)));
  if (wrong.length === 0) return null;
  const listedNorm = (ref.allAuthorSurnames || []).map(normalizeSurname);
  const unlisted = indexed.filter((n) => !listedNorm.some((l) => close(l, normalizeSurname(n))));
  return `Coauthor names don't match the published article: ${wrong.join(', ')} ${wrong.length === 1 ? 'is' : 'are'} not ${wrong.length === 1 ? 'an author' : 'authors'} of it${unlisted.length ? `; it lists ${unlisted.slice(0, 4).join(', ')}${unlisted.length > 4 ? ' and others' : ''}` : ''} (checked against the DOI record).`;
}

function normalizeSurname(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/g, '');
}

function extractCrossRefRecord(msg) {
  if (!msg) return null;
  const authors = (msg.author || []).map((a) => ({
    family: a.family || '',
    given: a.given || '',
  }));
  const year =
    msg.published?.['date-parts']?.[0]?.[0] ||
    msg['published-print']?.['date-parts']?.[0]?.[0] ||
    msg['published-online']?.['date-parts']?.[0]?.[0] ||
    msg.issued?.['date-parts']?.[0]?.[0] ||
    null;
  const title = Array.isArray(msg.title) ? msg.title[0] : (msg.title || '');
  const journal = Array.isArray(msg['container-title'])
    ? msg['container-title'][0]
    : (msg['container-title'] || '');
  const shortJournal = Array.isArray(msg['short-container-title'])
    ? msg['short-container-title'][0]
    : '';
  const type = msg.type || '';
  const isPeerReviewed =
    type === 'journal-article' &&
    Boolean((msg.ISSN && msg.ISSN.length > 0) || journal);

  return {
    sourceApi: 'CrossRef',
    doi: msg.DOI || null,
    title,
    authors,
    firstAuthorFamily: authors[0]?.family || '',
    year,
    journal,
    shortJournal,
    volume: msg.volume || null,
    issue: msg.issue || null,
    pages: msg.page || msg['article-number'] || null,
    type,
    isPeerReviewed,
    abstract: stripJatsXml(msg.abstract),
    inferredArticleKind: inferArticleKind(title, journal, type),
  };
}

function extractOpenAlexRecord(work) {
  if (!work) return null;
  const authors = (work.authorships || []).map((a) => {
    const display = a.author?.display_name || '';
    const parts = display.trim().split(/\s+/);
    return {
      family: parts.length > 0 ? parts[parts.length - 1] : '',
      given: parts.slice(0, -1).join(' '),
      display,
    };
  });
  const journal = work.primary_location?.source?.display_name || '';
  const sourceType = work.primary_location?.source?.type || '';
  const isPeerReviewed =
    (work.type === 'article' || work.type === 'review') &&
    (sourceType === 'journal' || Boolean(work.primary_location?.source?.issn_l));
  const rawDoi = work.doi ? work.doi.replace(/^https?:\/\/doi\.org\//i, '') : null;

  return {
    sourceApi: 'OpenAlex',
    doi: rawDoi,
    title: work.title || work.display_name || '',
    authors,
    firstAuthorFamily: authors[0]?.family || '',
    year: work.publication_year || null,
    journal,
    shortJournal: '',
    volume: work.biblio?.volume || null,
    issue: work.biblio?.issue || null,
    pages:
      work.biblio?.first_page && work.biblio?.last_page
        ? work.biblio.first_page === work.biblio.last_page
          ? work.biblio.first_page
          : `${work.biblio.first_page}-${work.biblio.last_page}`
        : work.biblio?.first_page || null,
    type: work.type || '',
    isPeerReviewed,
    abstract: reconstructOpenAlexAbstract(work.abstract_inverted_index),
    inferredArticleKind:
      work.type === 'review'
        ? 'review'
        : inferArticleKind(work.title || '', journal, work.type || ''),
  };
}

function inferArticleKind(title, journal, type) {
  if (type === 'review') return 'review';
  const t = (title || '').toLowerCase();
  const j = (journal || '').toLowerCase();
  if (
    /\b(?:review|systematic review|meta-analysis|mini-review|overview|perspectives|updates on)\b/.test(t) ||
    /\b(?:rev\.|reviews|trends in|annual review|current opinion)\b/.test(j)
  ) {
    return 'review';
  }
  return 'primary';
}

/**
 * Compares a student's submitted reference against a retrieved scholarly record
 * and classifies it strictly into one of the 5 verification statuses.
 */
export function classifyVerificationResult(
  ref,
  { doiRecord = null, searchRecord = null, doiNotFound = false, apiErrors = [] },
  recencyYears = 10,
  currentYear = new Date().getFullYear(),
) {
  const cutoffYear = currentYear - recencyYears;
  const record = doiRecord || searchRecord;

  // Case 1: Network/API failure with no record resolved
  if (!record && apiErrors.length > 0) {
    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.UNVERIFIABLE,
      discrepancies: [],
      summary: `Could not complete live lookup (${apiErrors.join('; ')}). Manual verification required.`,
      // The services could not be reached: says nothing about the source itself
      lookupFailed: true,
      verifiedRecord: null,
      abstract: null,
      isWithinRecency: ref.year ? ref.year >= cutoffYear : null,
      isPeerReviewed: null,
      inferredArticleKind: null,
    };
  }

  // Case 2: Non-peer-reviewed website URL explicitly submitted
  if (ref.isNonPeerReviewedUrl && !record) {
    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.UNVERIFIABLE,
      discrepancies: ['Non-peer-reviewed web/database source rather than an indexed peer-reviewed journal article.'],
      summary: 'Non-peer-reviewed website or database URL detected; not an eligible peer-reviewed journal article.',
      verifiedRecord: null,
      abstract: null,
      isWithinRecency: ref.year ? ref.year >= cutoffYear : null,
      isPeerReviewed: false,
      inferredArticleKind: null,
    };
  }

  // Case 3: Invalid DOI AND no matching title/author found in CrossRef or OpenAlex -> Confirmed Fabricated
  if (!record && ref.doi && doiNotFound) {
    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.FABRICATED,
      discrepancies: [
        `Submitted DOI (${ref.doi}) does not exist in CrossRef or OpenAlex.`,
        'No matching title and first-author record was found in CrossRef or OpenAlex bibliographic search.',
      ],
      summary: 'Invalid DOI and zero matching records found across CrossRef and OpenAlex — confirmed fabricated or AI-hallucinated reference.',
      verifiedRecord: null,
      abstract: null,
      isWithinRecency: ref.year ? ref.year >= cutoffYear : null,
      isPeerReviewed: false,
      inferredArticleKind: null,
    };
  }

  // Case 4: No DOI and no record found -> Unverifiable (distinguishing unverifiable from confirmed fabricated!)
  if (!record) {
    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.UNVERIFIABLE,
      discrepancies: ['No DOI provided and title/author search returned no high-confidence match in CrossRef or OpenAlex.'],
      summary: 'No matching record located without a DOI — verify manually in PubMed or Google Scholar before confirming fabrication.',
      verifiedRecord: null,
      abstract: null,
      isWithinRecency: ref.year ? ref.year >= cutoffYear : null,
      isPeerReviewed: null,
      inferredArticleKind: null,
    };
  }

  // Compare submitted metadata vs retrieved record
  const discrepancies = [];
  const sim = titleSimilarity(ref.title, record.title);
  const subFirst = normalizeSurname(ref.firstAuthorLast);
  const recFirst = normalizeSurname(record.firstAuthorFamily);
  const recAuthorsNorm = (record.authors || []).map((a) => normalizeSurname(a.family));

  const authorMatches =
    Boolean(subFirst && recFirst) &&
    (subFirst === recFirst || recAuthorsNorm.includes(subFirst));

  const yearDiff =
    ref.year && record.year ? Math.abs(ref.year - record.year) : 0;

  if (sim < 0.45) {
    discrepancies.push(`Title mismatch: submitted "${ref.title}" vs. indexed "${record.title}" (${Math.round(sim * 100)}% overlap).`);
  }

  if (subFirst && recFirst && !authorMatches) {
    discrepancies.push(`Author mismatch: submitted first author "${ref.firstAuthorLast}" not found in indexed authors (starts with "${record.firstAuthorFamily}").`);
  }

  if (yearDiff > 1) {
    discrepancies.push(`Year mismatch: submitted ${ref.year} vs. indexed ${record.year}.`);
  }

  if (ref.volume && record.volume && String(ref.volume) !== String(record.volume)) {
    discrepancies.push(`Volume mismatch: submitted vol. ${ref.volume} vs. indexed vol. ${record.volume}.`);
  }

  if (ref.pages && record.pages) {
    const normP = (p) => String(p).toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, '');
    const subP = normP(ref.pages);
    const recP = normP(record.pages);
    if (subP !== recP && !recP.includes(subP) && !subP.includes(recP)) {
      discrepancies.push(`Page/article number mismatch: submitted "${ref.pages}" vs. indexed "${record.pages}".`);
    }
  }

  const coauthorDiscrepancy = findCoauthorDiscrepancy(ref, record);
  // The paper exists (found by its title), but the DOI given doesn't open anything
  const brokenLinkDiscrepancy =
    !doiRecord && ref.doi && doiNotFound
      ? `The DOI link doesn't open the article: ${ref.doi} does not exist${record.doi ? `; the article's DOI is ${record.doi}` : ''}.`
      : null;

  // Distinguish: DOI resolved to a completely different paper OR major conflicts -> Metadata Mismatch / Partially Fabricated
  const majorTitleConflict = sim < 0.45;
  const majorAuthorConflict = Boolean(subFirst && recFirst && !authorMatches);
  const severeMismatch =
    (doiRecord && (majorTitleConflict || majorAuthorConflict)) ||
    (majorTitleConflict && majorAuthorConflict) ||
    discrepancies.length >= 2;

  if (severeMismatch) {
    // If search-only returned an unrelated paper and DOI was invalid, that's Confirmed Fabricated
    if (!doiRecord && ref.doi && doiNotFound && majorTitleConflict && majorAuthorConflict) {
      return {
        refId: ref.id,
        status: VERIFICATION_STATUS.FABRICATED,
        discrepancies: [
          `Submitted DOI (${ref.doi}) does not exist.`,
          'Closest search candidate is an unrelated paper — no real work matches submitted author/title.',
        ],
        summary: 'DOI is invalid and no real paper matches the cited authors or title — confirmed fabricated / likely AI-generated.',
        verifiedRecord: null,
        abstract: null,
        isWithinRecency: ref.year ? ref.year >= cutoffYear : null,
        isPeerReviewed: false,
        inferredArticleKind: null,
      };
    }

    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.MISMATCH,
      discrepancies,
      summary: doiRecord
        ? 'Submitted DOI resolves to a different paper or conflicts significantly with indexed authors/title/year.'
        : 'Indexed candidate conflicts with submitted citation metadata (partially fabricated or mismatched details).',
      verifiedRecord: record,
      abstract: record.abstract || null,
      isWithinRecency: record.year ? record.year >= cutoffYear : null,
      isPeerReviewed: record.isPeerReviewed,
      inferredArticleKind: record.inferredArticleKind,
    };
  }

  // Check if paper is peer-reviewed
  if (record.isPeerReviewed === false) {
    discrepancies.push(`Source type "${record.type}" may not be a peer-reviewed journal article.`);
  }

  // Check 10-year recency window (borderline = within grace years past cutoff -> 0 pts coaching note)
  const effectiveYear = record.year || ref.year;
  const isWithinRecency = effectiveYear ? effectiveYear >= cutoffYear : true;
  const graceYears = LOCKED_GRADING_STANDARD.pechenik.borderlineRecencyGraceYears ?? 1;
  const isBorderlineRecency = Boolean(
    LOCKED_GRADING_STANDARD.waivers.borderlineRecencySources &&
      effectiveYear &&
      effectiveYear < cutoffYear &&
      effectiveYear >= cutoffYear - graceYears,
  );

  if (!isWithinRecency) {
    return {
      refId: ref.id,
      status: VERIFICATION_STATUS.OUT_OF_DATE,
      discrepancies: [
        ...discrepancies,
        isBorderlineRecency
          ? `Published in ${effectiveYear}, borderline right past the ${recencyYears}-year cutoff (${cutoffYear}) — comment-only tip (0 pts, still counted).`
          : `Published in ${effectiveYear}, outside the ${recencyYears}-year recency window (cutoff: ${cutoffYear}).`,
      ],
      summary: isBorderlineRecency
        ? `Verified peer-reviewed article in ${record.journal || 'journal'} (${effectiveYear}) — borderline recency (comment-only tip, 0 pts).`
        : `Verified peer-reviewed article in ${record.journal || 'journal'}, but published in ${effectiveYear} (> ${recencyYears} years old).`,
      verifiedRecord: record,
      abstract: record.abstract || null,
      isWithinRecency: false,
      isBorderlineRecency,
      coauthorDiscrepancy,
      brokenLinkDiscrepancy,
      isPeerReviewed: record.isPeerReviewed,
      inferredArticleKind: record.inferredArticleKind,
    };
  }

  return {
    refId: ref.id,
    status: VERIFICATION_STATUS.VERIFIED,
    discrepancies,
    summary: `Verified peer-reviewed article (${record.sourceApi}) published in ${record.journal || 'indexed journal'} (${effectiveYear}).`,
    verifiedRecord: record,
    abstract: record.abstract || null,
    isWithinRecency: true,
    isPeerReviewed: record.isPeerReviewed !== false,
    coauthorDiscrepancy,
    brokenLinkDiscrepancy,
    inferredArticleKind: record.inferredArticleKind,
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) return { ok: false, notFound: true, status: 404, data: null };
    if (!res.ok) return { ok: false, notFound: false, status: res.status, data: null };
    const data = await res.json();
    return { ok: true, notFound: false, status: res.status, data };
  } catch (err) {
    return { ok: false, notFound: false, status: 0, error: err?.message || 'Network error', data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifySingleReference(ref, config, fetchImpl = fetchJsonWithTimeout) {
  const recencyYears = config?.recencyYears ?? 10;
  const currentYear = new Date().getFullYear();
  const apiErrors = [];
  let doiRecord = null;
  let searchRecord = null;
  let doiNotFound = false;

  // Step 1: Direct DOI lookup via CrossRef and OpenAlex
  if (ref.doi) {
    const crDoiUrl = `https://api.crossref.org/works/${encodeURIComponent(ref.doi)}`;
    const oaDoiUrl = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(ref.doi)}`;

    const [crRes, oaRes] = await Promise.all([fetchImpl(crDoiUrl), fetchImpl(oaDoiUrl)]);

    if (crRes.ok && crRes.data?.message) {
      doiRecord = extractCrossRefRecord(crRes.data.message);
    } else if (crRes.notFound) {
      doiNotFound = true;
    } else if (crRes.error) {
      apiErrors.push(`CrossRef DOI: ${crRes.error}`);
    }

    if (oaRes.ok && oaRes.data?.id) {
      const oaRec = extractOpenAlexRecord(oaRes.data);
      if (doiRecord) {
        // Enrich CrossRef record with OpenAlex abstract & review type if CrossRef lacked an abstract
        if (!doiRecord.abstract && oaRec.abstract) {
          doiRecord.abstract = oaRec.abstract;
        }
        if (oaRec.inferredArticleKind === 'review') {
          doiRecord.inferredArticleKind = 'review';
        }
      } else {
        doiRecord = oaRec;
        doiNotFound = false;
      }
    } else if (oaRes.notFound && !doiRecord) {
      doiNotFound = true;
    } else if (oaRes.error && !doiRecord) {
      apiErrors.push(`OpenAlex DOI: ${oaRes.error}`);
    }
  }

  // Step 2: Bibliographic search fallback when DOI is missing or not found
  if (!doiRecord && (ref.title || ref.firstAuthorLast)) {
    const queryStr = [ref.title, ref.firstAuthorLast, ref.year].filter(Boolean).join(' ').slice(0, 220);
    const crSearchUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(queryStr)}&rows=3`;
    const oaSearchUrl = `https://api.openalex.org/works?search=${encodeURIComponent(ref.title || queryStr)}&per-page=3`;

    const [crSearch, oaSearch] = await Promise.all([fetchImpl(crSearchUrl), fetchImpl(oaSearchUrl)]);

    const candidates = [];
    if (crSearch.ok && Array.isArray(crSearch.data?.message?.items)) {
      for (const item of crSearch.data.message.items) {
        candidates.push(extractCrossRefRecord(item));
      }
    } else if (crSearch.error) {
      apiErrors.push(`CrossRef Search: ${crSearch.error}`);
    }

    if (oaSearch.ok && Array.isArray(oaSearch.data?.results)) {
      for (const work of oaSearch.data.results) {
        candidates.push(extractOpenAlexRecord(work));
      }
    } else if (oaSearch.error) {
      apiErrors.push(`OpenAlex Search: ${oaSearch.error}`);
    }

    // Score candidates by title similarity + first author match
    let best = null;
    let bestScore = -1;
    for (const cand of candidates) {
      const tSim = titleSimilarity(ref.title, cand.title);
      const aMatch = normalizeSurname(ref.firstAuthorLast) === normalizeSurname(cand.firstAuthorFamily) ? 0.35 : 0;
      const yMatch = ref.year && cand.year && Math.abs(ref.year - cand.year) <= 1 ? 0.15 : 0;
      const score = tSim + aMatch + yMatch;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    // Only accept search candidate if it has meaningful similarity (>= 0.48)
    if (best && bestScore >= 0.48) {
      searchRecord = best;
      // Try attaching abstract from OpenAlex sibling candidate if missing
      if (!searchRecord.abstract) {
        const oaWithAbstract = candidates.find(
          (c) => c.sourceApi === 'OpenAlex' && c.abstract && titleSimilarity(c.title, searchRecord.title) >= 0.65,
        );
        if (oaWithAbstract) searchRecord.abstract = oaWithAbstract.abstract;
      }
    }
  }

  return classifyVerificationResult(
    ref,
    { doiRecord, searchRecord, doiNotFound, apiErrors },
    recencyYears,
    currentYear,
  );
}

/**
 * Verifies all references with a strict concurrency limit of 3 simultaneous requests.
 */
export async function verifyAllReferences(references, config, onProgress = null, concurrency = 3) {
  const results = new Array(references.length);
  let nextIndex = 0;
  let completed = 0;

  async function worker() {
    while (nextIndex < references.length) {
      const idx = nextIndex;
      nextIndex += 1;
      const ref = references[idx];
      const res = await verifySingleReference(ref, config);
      results[idx] = res;
      completed += 1;
      if (onProgress) {
        onProgress({
          completed,
          total: references.length,
          latest: res,
        });
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, references.length)) }, () => worker());
  await Promise.all(workers);

  const byRefId = {};
  for (const r of results) {
    if (r) byRefId[r.refId] = r;
  }
  return byRefId;
}
