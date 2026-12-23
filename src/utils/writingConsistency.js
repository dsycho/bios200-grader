/**
 * Layer 2b: Spelling, Typographical Errors, Acronym/Abbreviation Inconsistencies,
 * and Internal Writing & Formatting Consistency Engine (Section 6 of BIOS 200 Instructions).
 *
 * Every detected issue includes:
 * - categoryId: 'spelling_typos' | 'acronyms' | 'writing_consistency'
 * - location: human-readable section / paragraph location
 * - original: student's original wording
 * - explanation: clear, objective explanation
 * - correction: concrete suggested correction
 * - suggestedDeduction: recommended transparent point deduction
 */

import { resolveGradingStandard } from '../data/gradingStandard.js';

const COMMON_TYPOS = [
  { wrong: /\brecieve\b/gi, right: 'receive', note: 'Misspelled word' },
  { wrong: /\bseperate\b/gi, right: 'separate', note: 'Misspelled word' },
  { wrong: /\boccured\b/gi, right: 'occurred', note: 'Misspelled word' },
  { wrong: /\boccurance\b/gi, right: 'occurrence', note: 'Misspelled word' },
  { wrong: /\bneccessary\b/gi, right: 'necessary', note: 'Misspelled word' },
  { wrong: /\bdefinately\b/gi, right: 'definitely', note: 'Misspelled word' },
  { wrong: /\buntill\b/gi, right: 'until', note: 'Misspelled word' },
  { wrong: /\benviroment\b/gi, right: 'environment', note: 'Misspelled word' },
  { wrong: /\bexperiement\b/gi, right: 'experiment', note: 'Misspelled word' },
  { wrong: /\binflamation\b/gi, right: 'inflammation', note: 'Misspelled scientific term' },
  { wrong: /\binflammtory\b/gi, right: 'inflammatory', note: 'Misspelled scientific term' },
  { wrong: /\bneuroinflamatory\b/gi, right: 'neuroinflammatory', note: 'Misspelled scientific term' },
  { wrong: /\bmicrobiata\b/gi, right: 'microbiota', note: 'Misspelled scientific term' },
  { wrong: /\bpostpartem\b/gi, right: 'postpartum', note: 'Misspelled scientific term' },
  { wrong: /\bcortizol\b/gi, right: 'cortisol', note: 'Misspelled scientific term' },
  { wrong: /\bdepresion\b/gi, right: 'depression', note: 'Misspelled word' },
  { wrong: /\bpregnacy\b/gi, right: 'pregnancy', note: 'Misspelled word' },
  { wrong: /\bsignificanly\b/gi, right: 'significantly', note: 'Misspelled word' },
  { wrong: /\bstudys\b/gi, right: 'studies', note: 'Misspelled plural noun' },
  { wrong: /\bvise[\s-]versa\b/gi, right: 'vice versa', note: 'Misspelled phrase' },
  { wrong: /\bunideal\b/gi, right: 'not ideal', note: 'Not a standard English word' },
  { wrong: /\bthier\b/gi, right: 'their', note: 'Typographical error' },
  { wrong: /\bteh\b/gi, right: 'the', note: 'Typographical error' },
  { wrong: /\badn\b/gi, right: 'and', note: 'Typographical error' },
  { wrong: /\bwich\b/gi, right: 'which', note: 'Typographical error' },
  { wrong: /\bbecouse\b/gi, right: 'because', note: 'Misspelled word' },
  { wrong: /\bconrol\b/gi, right: 'control', note: 'Typographical error' },
];

const US_UK_SPELLING_PAIRS = [
  { us: 'characterized', uk: 'characterised' },
  { us: 'randomized', uk: 'randomised' },
  { us: 'analyze', uk: 'analyse' },
  { us: 'analyzed', uk: 'analysed' },
  { us: 'behavior', uk: 'behaviour' },
  { us: 'behavioral', uk: 'behavioural' },
  { us: 'estrogen', uk: 'oestrogen' },
  { us: 'fetal', uk: 'foetal' },
  { us: 'tumor', uk: 'tumour' },
  { us: 'modeling', uk: 'modelling' },
  { us: 'signaling', uk: 'signalling' },
  { us: 'program', uk: 'programme' },
  { us: 'organization', uk: 'organisation' },
  { us: 'hemoglobin', uk: 'haemoglobin' },
  { us: 'pediatric', uk: 'paediatric' },
  { us: 'anemia', uk: 'anaemia' },
  { us: 'etiology', uk: 'aetiology' },
];

const HYPHENATION_PAIRS = [
  { hyphen: 'pro-inflammatory', solid: 'proinflammatory' },
  { hyphen: 'anti-inflammatory', solid: 'antiinflammatory' },
  { hyphen: 'non-pharmacological', solid: 'nonpharmacological' },
  { hyphen: 'short-chain', solid: 'short chain' },
  { hyphen: 'gut-brain', solid: 'gut brain' },
  { hyphen: 'blood-brain', solid: 'blood brain' },
  { hyphen: 'germ-free', solid: 'germ free' },
  { hyphen: 'home-based', solid: 'home based' },
  { hyphen: 'meta-analysis', solid: 'meta analysis' },
  { hyphen: 'meta-analyses', solid: 'meta analyses' },
  { hyphen: 'post-delivery', solid: 'postdelivery' },
  { hyphen: 'stress-related', solid: 'stress related' },
  { hyphen: 'well-being', solid: 'wellbeing' },
  { hyphen: 'follow-up', solid: 'followup' },
  { hyphen: 'cell-mediated', solid: 'cell mediated' },
];

const UNIVERSAL_ACRONYMS = new Set([
  'DNA', 'RNA', 'mRNA', 'rRNA', 'tRNA', 'cDNA', 'ATP', 'ADP', 'AMP', 'GTP', 'NADH',
  'PCR', 'qPCR', 'ELISA', 'MRI', 'fMRI', 'CT', 'PET', 'EEG', 'UV', 'IR',
  'HIV', 'AIDS', 'COVID', 'SARS', 'WHO', 'CDC', 'NIH', 'FDA', 'EPA', 'USDA',
  'US', 'USA', 'UK', 'EU', 'UN', 'PH', 'DOI', 'URL', 'PDF', 'HTML', 'XML', 'API',
  'BIOS', 'SWS', 'ESV', 'NIV', 'NASB', 'KJV', 'NLT', 'NRSV', 'CSB', 'NKJV',
  'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'SD', 'SE', 'CV', 'OR', 'CI', 'RR', 'HR',
  'IL', 'TNF', 'IFN', 'TGF', 'NF', 'APOE', 'TLR', 'ROS', 'NO', 'CNS', 'PNS', 'ANS', 'ENS', 'GI', 'BMI',
]);

function sectionLabel(sec) {
  const map = {
    header: 'Header',
    abstract: 'Abstract',
    introduction: 'Introduction',
    body: 'Body Paragraphs',
    discussion: 'Discussion / Conclusion',
    faith_science: 'Faith & Science Integration',
    bibliography: 'Bibliography',
  };
  return map[sec] || sec || 'Manuscript';
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function jaccardWords(a, b) {
  const tok = (s) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
  const sA = tok(a);
  const sB = tok(b);
  if (sA.size < 12 || sB.size < 12) return 0;
  let inter = 0;
  for (const w of sA) if (sB.has(w)) inter += 1;
  return inter / (sA.size + sB.size - inter);
}

/**
 * Checks whether "et al." italicization is consistent throughout the manuscript
 * when italic span data (from .docx XML or PDF font inspection) is available.
 * Per BIOS 200 Exception:
 * - Consistently italicized -> OK
 * - Consistently non-italicized -> OK
 * - Alternates between italicized and non-italicized -> Deduct points!
 */
export function checkEtAlItalicConsistency(manuscriptParagraphs, paragraphSections) {
  let italicizedCount = 0;
  let nonItalicizedCount = 0;
  const italicLocations = [];
  const plainLocations = [];

  for (const para of manuscriptParagraphs) {
    if (!Array.isArray(para.italicSpans)) continue;
    const sec = sectionLabel(paragraphSections[para.index]);
    const etAlRegex = /\bet\.?\s+al\.?/gi;
    let m;
    while ((m = etAlRegex.exec(para.text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      const isItal = para.italicSpans.some((sp) => {
        if (typeof sp.start === 'number' && typeof sp.end === 'number') {
          return sp.start <= start + 1 && sp.end >= end - 1;
        }
        return (sp.text || '').toLowerCase().includes('et al');
      });
      if (isItal) {
        italicizedCount += 1;
        italicLocations.push(`${sec} (Paragraph ${para.index + 1})`);
      } else {
        nonItalicizedCount += 1;
        plainLocations.push(`${sec} (Paragraph ${para.index + 1})`);
      }
    }
  }

  const isAlternating = italicizedCount > 0 && nonItalicizedCount > 0;
  return {
    checked: italicizedCount + nonItalicizedCount > 0,
    italicizedCount,
    nonItalicizedCount,
    isAlternating,
    italicLocations,
    plainLocations,
  };
}

// Compound-prefix biological/medical terms where one word contributes 2 letters to an acronym (e.g., polycystic -> PC)
const KNOWN_SPELLED_TERMS_FOR_ACRONYMS = {
  PCOS: /\bpolycystic\s+ovar(?:ian|y)\s+syndrome\b/i,
  PPD: /\bpost[\s-]?partum\s+depression\b/i,
  PTSD: /\bpost[\s-]?traumatic\s+stress\s+disorder\b/i,
  GERD: /\bgastro[\s-]?esophageal\s+reflux\s+disease\b/i,
  COPD: /\bchronic\s+obstructive\s+pulmonary\s+disease\b/i,
  ADHD: /\battention[\s-]?deficit[\s/]+hyperactivity\s+disorder\b/i,
  NSAID: /\bnon[\s-]?steroidal\s+anti[\s-]?inflammatory\s+drugs?\b/i,
  BDNF: /\bbrain[\s-]?derived\s+neurotrophic\s+factor\b/i,
  SCFA: /\bshort[\s-]?chain\s+fatty\s+acids?\b/i,
  HPA: /\bhypothalamic[\s-]+pituitary[\s-]+adrenal\b/i,
  EPDS: /\bedinburgh\s+post[\s-]?natal\s+depression\s+scale\b/i,
  MDD: /\bmajor\s+depressive\s+disorder\b/i,
  GAD: /\bgeneralized\s+anxiety\s+disorder\b/i,
  ASD: /\bautism\s+spectrum\s+disorder\b/i,
  IBS: /\birritable\s+bowel\s+syndrome\b/i,
  IBD: /\binflammatory\s+bowel\s+disease\b/i,
  BBB: /\bblood[\s-]+brain\s+barrier\b/i,
  LPS: /\blipo[\s-]?polysaccharides?\b/i,
  GDM: /\bgestational\s+diabetes\s+mellitus\b/i,
  T2D: /\btype\s*2\s+diabetes\b/i,
  CVD: /\bcardio[\s-]?vascular\s+disease\b/i,
  HIIT: /\bhigh[\s-]?intensity\s+interval\s+training\b/i,
  MICT: /\bmoderate[\s-]?intensity\s+continuous\s+training\b/i,
  SSRIs: /\bselective\s+serotonin\s+reuptake\s+inhibitors?\b/i,
  SSRI: /\bselective\s+serotonin\s+reuptake\s+inhibitors?\b/i,
};

const MINOR_INITIALISM_WORDS = new Set(['of', 'the', 'and', 'in', 'for', 'to', 'a', 'an', 'with', 'on', 'by']);

/**
 * Checks whether `textBefore` contains a spelled-out multi-word phrase matching `code`
 * (e.g., "polycystic ovarian syndrome" -> "PCOS", or "short-chain fatty acids" -> "SCFA")
 * that was written WITHOUT "(CODE)".
 */
function findEarlierSpelledTerm(textBefore, code) {
  if (!textBefore || !code) return null;
  const base = code.replace(/s$/, '');
  const knownRe = KNOWN_SPELLED_TERMS_FOR_ACRONYMS[code] || KNOWN_SPELLED_TERMS_FOR_ACRONYMS[base];
  if (knownRe) {
    // A known term is matched exactly; letter-by-letter guessing would find false matches
    // (a nearby phrase that merely starts with the same letters)
    const km = textBefore.match(knownRe);
    return km ? km[0] : null;
  }

  // General initialism matcher for 3–6 letter acronyms (splitting hyphenated terms too)
  if (!/^[A-Z]{3,6}$/.test(base)) return null;
  const tokens = [];
  const tokRe = /[A-Za-z]+(?:-[A-Za-z]+)*/g;
  let tm;
  while ((tm = tokRe.exec(textBefore)) !== null) {
    const raw = tm[0];
    const parts = raw.split('-').filter(Boolean);
    for (const part of parts) {
      tokens.push({ word: part, start: tm.index, end: tm.index + raw.length });
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].word[0].toUpperCase() !== base[0]) continue;
    let letterIdx = 0;
    let endTok = i;
    for (let j = i; j < Math.min(tokens.length, i + base.length + 3) && letterIdx < base.length; j += 1) {
      const w = tokens[j].word;
      const lower = w.toLowerCase();
      if (w[0].toUpperCase() === base[letterIdx]) {
        letterIdx += 1;
        endTok = j;
      } else if (MINOR_INITIALISM_WORDS.has(lower)) {
        continue;
      } else {
        break;
      }
    }
    if (letterIdx === base.length && endTok > i) {
      const phrase = textBefore.slice(tokens[i].start, tokens[endTok].end).trim();
      // Reject all-caps matches or overly long spans
      if (phrase !== phrase.toUpperCase() && phrase.length <= 80 && !/[.;:!?]/.test(phrase)) {
        return phrase;
      }
    }
  }
  return null;
}

/**
 * Deterministic scanner for non-scientific overstatement ("prove" / "proved" / "proven")
 * across all prose sections, excluding headers, bibliographies, and permitted Scripture quotes.
 */
export function scanProveLanguage(manuscriptParagraphs, paragraphSections, permittedBiblicalQuotes = []) {
  const findings = [];
  const quotesByPara = new Map();
  for (const q of permittedBiblicalQuotes || []) {
    if (!quotesByPara.has(q.paragraphIndex)) quotesByPara.set(q.paragraphIndex, []);
    quotesByPara.get(q.paragraphIndex).push(q);
  }

  const proveRe = /\b(prove|proved|proven|proves)\b/gi;
  for (const para of manuscriptParagraphs || []) {
    const sec = paragraphSections?.[para.index] || 'body';
    if (sec === 'header' || sec === 'bibliography') continue;
    const loc = `${sectionLabel(sec)} (Paragraph ${para.index + 1})`;
    const bibSpans = quotesByPara.get(para.index) || [];

    proveRe.lastIndex = 0;
    let m;
    while ((m = proveRe.exec(para.text)) !== null) {
      const idx = m.index;
      // Exclude occurrences inside permitted Biblical quotations
      const insideScripture = bibSpans.some((sp) => idx >= sp.startOffset && idx < sp.endOffset);
      if (insideScripture) continue;

      const sStart = Math.max(0, idx - 35);
      const sEnd = Math.min(para.text.length, idx + m[0].length + 35);
      const snippet = `${sStart > 0 ? '…' : ''}${para.text.slice(sStart, sEnd).trim()}${sEnd < para.text.length ? '…' : ''}`;
      findings.push({
        paragraphIndex: para.index,
        section: sec,
        location: loc,
        word: m[1],
        snippet,
        excerpt: snippet,
      });
    }
  }

  return findings;
}

/** True when two names differ in exactly one position and both letters there are vowels (accents removed). */
export function differsByOneVowel(a, b) {
  const plain = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const x = plain(a);
  const y = plain(b);
  if (x.length !== y.length) return false;
  let diffs = 0;
  for (let i = 0; i < x.length; i += 1) {
    if (x[i] === y[i]) continue;
    diffs += 1;
    if (!/[aeiouy]/.test(x[i]) || !/[aeiouy]/.test(y[i])) return false;
  }
  return diffs === 1;
}

export function runWritingConsistencyAnalysis(layer1, layer2, config = null) {
  const std = resolveGradingStandard(config);
  const { split, sectionCheck } = layer1;
  const paras = split.manuscriptParagraphs.filter((p) => sectionCheck.paragraphSections[p.index] !== 'header');

  const proseTypoPts = std.waivers.proseSpellingAndTypos ? 0 : 0.5;
  const authorTypoPts = std.activeDeductions.misspelledAuthorSurnameIsolated ?? 0.5;
  const acronymPts = std.scientificVoice.acronymErrorDeduction ?? 0.5;
  const waiveAbstractToIntro = std.scientificVoice.waiveAbstractAcronymIfDefinedInIntro !== false;
  const etAlAlternatingPts = std.activeDeductions.alternatingEtAlItalicsDeduction ?? 1.0;
  const polishTipPts = std.waivers.apostrophesUsUkHyphenationOrdinalsConversational ? 0 : 0.5;
  const dupParaPts = std.activeDeductions.duplicatedParagraphDeduction ?? 1.5;

  const spellingErrors = [];
  const acronymErrors = [];
  const consistencyErrors = [];
  const styleTips = [];

  // ---------------------------------------------------------------------------
  // 1. SPELLING & TYPOGRAPHICAL ERRORS
  // Locked BIOS 200 standard (runtime config):
  // - Prose spelling/typos are WAIVED (0 pts, comment-only tips).
  // - Misspelled author surnames (-0.5) are KEPT as deductions.
  // ---------------------------------------------------------------------------
  for (const para of paras) {
    const loc = `${sectionLabel(sectionCheck.paragraphSections[para.index])} (Paragraph ${para.index + 1})`;

    // a) Known misspellings / typos -> 0-pt comment-only tip
    for (const rule of COMMON_TYPOS) {
      rule.wrong.lastIndex = 0;
      let m;
      while ((m = rule.wrong.exec(para.text)) !== null) {
        const tip = {
          categoryId: 'spelling_typos',
          location: loc,
          original: m[0],
          explanation: proseTypoPts === 0
            ? `Tip (0 pts): ${rule.note}: "${m[0]}" → "${rule.right}".`
            : `${rule.note}: "${m[0]}" → "${rule.right}".`,
          correction: rule.right,
          deduction: proseTypoPts,
          isTip: proseTypoPts === 0,
        };
        spellingErrors.push(tip);
        if (proseTypoPts === 0) styleTips.push(tip);
      }
    }

    // b) Accidentally duplicated consecutive words -> 0-pt comment-only tip
    const dupWordRe = /\b(the|a|an|in|of|to|and|or|is|are|was|were|that|for|with|on|at|by|as|be|from|this|these|have|has)\s+\1\b/gi;
    let dm;
    while ((dm = dupWordRe.exec(para.text)) !== null) {
      const tip = {
        categoryId: 'spelling_typos',
        location: loc,
        original: dm[0],
        explanation: proseTypoPts === 0
          ? `Tip (0 pts): Duplicated word ("${dm[0]}").`
          : `Duplicated word ("${dm[0]}").`,
        correction: dm[1],
        deduction: proseTypoPts,
        isTip: proseTypoPts === 0,
      };
      spellingErrors.push(tip);
      if (proseTypoPts === 0) styleTips.push(tip);
    }

    // c) Missing space after sentence period -> 0-pt comment-only tip
    const missingSpaceRe = /([a-z]{3,})\.([A-Z][a-z]{2,})/g;
    let sm;
    while ((sm = missingSpaceRe.exec(para.text)) !== null) {
      const tip = {
        categoryId: 'spelling_typos',
        location: loc,
        original: sm[0],
        explanation: proseTypoPts === 0
          ? `Tip (0 pts): Missing space after period in "${sm[0]}".`
          : `Missing space after period in "${sm[0]}".`,
        correction: `${sm[1]}. ${sm[2]}`,
        deduction: proseTypoPts,
        isTip: proseTypoPts === 0,
      };
      spellingErrors.push(tip);
      if (proseTypoPts === 0) styleTips.push(tip);
    }
  }

  // d) Misspelled author surnames (-0.5, KEPT as clear deduction; deduplicated per unique misspelled author)
  const seenAuthorTypos = new Set();
  const typoPairs = layer2.crossCheck.authorTypoPairs || [];
  if (typoPairs.length > 0) {
    for (const { citation: orphan, reference: ref } of typoPairs) {
      const isSecondAuthorTypo =
        orphan.firstAuthorNorm === ref.firstAuthorNorm &&
        Boolean(orphan.secondAuthor && ref.secondAuthorLast);
      const wrongName = isSecondAuthorTypo ? orphan.secondAuthor : orphan.firstAuthor;
      const rightName = isSecondAuthorTypo ? ref.secondAuthorLast : ref.firstAuthorLast;
      const key = `${isSecondAuthorTypo ? orphan.secondAuthorNorm : orphan.firstAuthorNorm}|${ref.id}`;
      if (seenAuthorTypos.has(key)) continue;
      seenAuthorTypos.add(key);
      // In text read from page pictures, one vowel apart is usually an accented letter misread ("Montánchez" read
      // as "Banitez" in one place and "Benitez" in another): a note to check, not a deduction
      if (layer1.readFromPictures && differsByOneVowel(wrongName, rightName)) {
        styleTips.push({
          categoryId: 'spelling_typos',
          location: `${sectionLabel(orphan.section)} (Paragraph ${orphan.paragraphIndex + 1})`,
          original: orphan.fullParen,
          explanation: `Tip (0 pts): "${wrongName}" in the text vs. "${rightName}" in the bibliography differ by one vowel — likely an accented letter misread from the page picture; check the original.`,
          correction: rightName,
          deduction: 0,
          isTip: true,
        });
        continue;
      }
      spellingErrors.push({
        categoryId: 'spelling_typos',
        location: `${sectionLabel(orphan.section)} (Paragraph ${orphan.paragraphIndex + 1})`,
        original: orphan.fullParen,
        explanation: `Misspelled author surname "${wrongName}" (bibliography lists "${rightName}").`,
        correction: orphan.fullParen.replace(wrongName, rightName),
        deduction: authorTypoPts,
        isAuthorTypo: true,
      });
    }
  } else {
    for (const orphan of layer2.crossCheck.orphanCitations) {
      if (!orphan.firstAuthorNorm || orphan.firstAuthorNorm.length < 4) continue;
      for (const ref of layer2.references) {
        if (!ref.firstAuthorNorm || orphan.firstAuthorNorm === ref.firstAuthorNorm) continue;
        const dist = levenshtein(orphan.firstAuthorNorm, ref.firstAuthorNorm);
        if (dist > 0 && dist <= 2 && (!orphan.year || !ref.year || orphan.year === ref.year)) {
          const key = `${orphan.firstAuthorNorm}|${ref.id}`;
          if (seenAuthorTypos.has(key)) break;
          seenAuthorTypos.add(key);
          spellingErrors.push({
            categoryId: 'spelling_typos',
            location: `${sectionLabel(orphan.section)} (Paragraph ${orphan.paragraphIndex + 1})`,
            original: orphan.fullParen,
            explanation: `Misspelled author surname "${orphan.firstAuthor}" (bibliography lists "${ref.firstAuthorLast}").`,
            correction: orphan.fullParen.replace(orphan.firstAuthor, ref.firstAuthorLast),
            deduction: authorTypoPts,
            isAuthorTypo: true,
          });
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. ACRONYM & ABBREVIATION INCONSISTENCIES (-0.5 per distinct acronym error)
  // - Removed -0.25 "defined-but-unused" penalty.
  // - Detects full term written earlier without "(ACRONYM)" followed by bare acronym later.
  // ---------------------------------------------------------------------------
  const fullTextMain = paras.map((p) => p.text).join('\n\n');
  const definedAcronyms = new Map(); // base acr -> [{ term, form, defEnd, location, section, paraIdx }]
  const acronymBase = (acr) => acr.replace(/s$/, '');
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const defParenRe = /([A-Za-z][A-Za-z\-’']+(?:\s+[A-Za-z][A-Za-z\-’']+){1,6})\s*\(([A-Z][A-Z0-9\-]{1,7}s?)\)/g;
  const defCommaRe = /([A-Za-z][A-Za-z\-’']+(?:\s+[A-Za-z][A-Za-z\-’']+){2,5}),\s+([A-Z]{3,6}),/g;

  for (const para of paras) {
    const sec = sectionCheck.paragraphSections[para.index];
    const loc = `${sectionLabel(sec)} (Paragraph ${para.index + 1})`;

    const recordDef = (rawTerm, acr, defEnd, strict = false) => {
      const words = rawTerm.trim().split(/\s+/);
      const acrClean = acronymBase(acr);
      // "a, b, PCOS, and c" is a list, not a definition: the comma form needs the spelled-out term itself
      const knownTermRe = KNOWN_SPELLED_TERMS_FOR_ACRONYMS[acr] || KNOWN_SPELLED_TERMS_FOR_ACRONYMS[acrClean];
      if (strict && knownTermRe && !new RegExp(`${knownTermRe.source}$`, 'i').test(rawTerm.trim())) return;
      let initialMatched = false;
      const neededWords = Math.min(words.length, Math.max(2, acrClean.length + 1));
      let bestTerm = words.slice(-Math.min(words.length, acrClean.length)).join(' ');
      for (let len = 2; len <= neededWords; len += 1) {
        const candidate = words.slice(-len).join(' ');
        const cleanedCand = candidate.replace(/^(?:the|a|an|of|for|in|called|with|and|or)\s+/i, '');
        if (cleanedCand && cleanedCand[0].toUpperCase() === acrClean[0]) {
          bestTerm = cleanedCand;
          initialMatched = true;
          break;
        }
      }
      if (strict && !initialMatched) return;
      bestTerm = bestTerm.replace(/^(?:the|a|an|of|for|in|called|with|and|or)\s+/i, '').trim();
      if (bestTerm.split(/[\s-]+/).filter(Boolean).length < 2) return;

      if (!definedAcronyms.has(acrClean)) definedAcronyms.set(acrClean, []);
      definedAcronyms.get(acrClean).push({
        term: bestTerm,
        form: acr,
        defEnd,
        location: loc,
        section: sec,
        paraIdx: para.index,
      });
    };

    let m;
    defParenRe.lastIndex = 0;
    while ((m = defParenRe.exec(para.text)) !== null) {
      if (/^(?:19|20)\d{2}/.test(m[2])) continue;
      if (UNIVERSAL_ACRONYMS.has(m[2]) || UNIVERSAL_ACRONYMS.has(acronymBase(m[2]))) continue;
      recordDef(m[1], m[2], m.index + m[0].length);
    }
    defCommaRe.lastIndex = 0;
    while ((m = defCommaRe.exec(para.text)) !== null) {
      if (UNIVERSAL_ACRONYMS.has(m[2])) continue;
      recordDef(m[1], m[2], m.index + m[0].length, true);
    }
  }

  const penalizedAcronymBases = new Set();

  for (const [base, defs] of definedAcronyms.entries()) {
    const acr = defs[0].form;
    const nonAbstractDefs = defs.filter((d) => d.section !== 'abstract');

    const firstDef = defs[0];
    const afterTermAnchor = nonAbstractDefs[0] || firstDef;

    const getTextAfterDef = (anchor) => {
      const chunks = [];
      for (const p of paras) {
        if (p.index < anchor.paraIdx) continue;
        if (p.index === anchor.paraIdx) {
          chunks.push(p.text.slice(anchor.defEnd));
        } else {
          if (p.text.length < 110 && !p.text.endsWith('.')) continue;
          chunks.push(p.text);
        }
      }
      return chunks.join('\n');
    };

    const laterTextAll = getTextAfterDef(firstDef);
    const acrUsesLater = (laterTextAll.match(new RegExp(`\\b${escRe(base)}s?\\b`, 'g')) || []).length;

    const laterTextAnchor = getTextAfterDef(afterTermAnchor);
    const termEsc = afterTermAnchor.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const fullTermUsesLater = (laterTextAnchor.match(new RegExp(`\\b${termEsc}\\b`, 'gi')) || []).length;

    // Defined-but-unused penalty is REMOVED (waived to 0 pts).
    // Deduct -0.5 if defined and then unnecessarily alternated with the spelled-out phrase.
    if (fullTermUsesLater >= 3 && acrUsesLater >= 1) {
      penalizedAcronymBases.add(base);
      // Charge the section where the alternating starts: the first spelled-out use after the first definition
      // (e.g. an Abstract that defines "SOC" and keeps writing "soil organic carbon")
      const firstTermRe = new RegExp(`\\b${firstDef.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b(?!\\s*\\()`, 'i');
      const firstAlternation = paras.find((p) =>
        p.index > firstDef.paraIdx
          ? firstTermRe.test(p.text)
          : p.index === firstDef.paraIdx && firstTermRe.test(p.text.slice(firstDef.defEnd)),
      );
      const alternationLoc = firstAlternation
        ? `${sectionLabel(sectionCheck.paragraphSections[firstAlternation.index])} (Paragraph ${firstAlternation.index + 1}) and after`
        : `Multiple paragraphs after ${afterTermAnchor.location}`;
      acronymErrors.push({
        categoryId: 'acronyms',
        acronymBase: base,
        location: alternationLoc,
        original: `Alternates between "${afterTermAnchor.term}" (${fullTermUsesLater}×) and "${acr}" (${acrUsesLater}×)`,
        explanation: `Unnecessarily alternates between the full term "${afterTermAnchor.term}" and its established abbreviation "${acr}" after definition.`,
        correction: `Use "${acr}" consistently after defining "${afterTermAnchor.term} (${acr})" on first use.`,
        deduction: acronymPts,
      });
    }
  }

  // Check for undefined non-universal acronyms (including full term written earlier WITHOUT "(ACRONYM)" followed by bare acronym later)
  const undefinedReported = new Set();
  for (let pi = 0; pi < paras.length; pi += 1) {
    const para = paras[pi];
    const sec = sectionCheck.paragraphSections[para.index];
    const loc = `${sectionLabel(sec)} (Paragraph ${para.index + 1})`;
    const acrRe = /\b([A-Z]{3,6}s?)\b/g;
    let am;
    while ((am = acrRe.exec(para.text)) !== null) {
      const code = am[1];
      const base = acronymBase(code);
      if (UNIVERSAL_ACRONYMS.has(code) || UNIVERSAL_ACRONYMS.has(base) || undefinedReported.has(base)) continue;
      if (/^(?:THE|AND|FOR|WITH|FROM|THAT|THIS|HAVE|INTO|NOT|ARE|BUT|ALL|CAN|MAY|ONE|TWO|NEW|OUR|GOD|LORD|STUDY|THEME|PAPER|TABLE|NOTE|BODY|FAITH)$/.test(base)) {
        continue;
      }
      const defs = definedAcronyms.get(base);
      const hasLaterNonAbstractUse = (beforeParaIdx = Infinity) =>
        paras.slice(pi + 1).some(
          (p) =>
            p.index < beforeParaIdx &&
            sectionCheck.paragraphSections[p.index] !== 'abstract' &&
            new RegExp(`\\b${escRe(base)}s?\\b`).test(p.text),
        );

      if (!defs) {
        // Abstract vs. Introduction nuance: if an undefined acronym appears in the Abstract AND later in the main paper,
        // waive Abstract and charge the -0.5 at its first non-Abstract occurrence (e.g., Introduction / Body).
        if (waiveAbstractToIntro && sec === 'abstract' && hasLaterNonAbstractUse()) {
          continue;
        }
        const textBefore = [
          ...paras.slice(0, pi).map((p) => p.text),
          para.text.slice(0, am.index),
        ].join(' ');
        const earlierFullTerm = findEarlierSpelledTerm(textBefore, code);
        const totalOccurrences = (fullTextMain.match(new RegExp(`\\b${escRe(base)}s?\\b`, 'g')) || []).length;

        if (earlierFullTerm) {
          undefinedReported.add(base);
          penalizedAcronymBases.add(base);
          acronymErrors.push({
            categoryId: 'acronyms',
            acronymBase: base,
            location: loc,
            original: code,
            explanation: `Acronym "${code}" is used without definition after "${earlierFullTerm}" was written earlier without "(${code})".`,
            correction: `Define "${earlierFullTerm} (${code})" at first mention, then use "${code}" consistently.`,
            deduction: acronymPts,
          });
        } else if (totalOccurrences >= 2) {
          undefinedReported.add(base);
          penalizedAcronymBases.add(base);
          // Spelled out only later, without "(CODE)"? Say so: "PSS" used 3× before "Perceived Stress Scale"
          const textAfter = [para.text.slice(am.index + code.length), ...paras.slice(pi + 1).map((p) => p.text)].join(' ');
          const laterFullTerm = findEarlierSpelledTerm(textAfter, code);
          const usesBefore = laterFullTerm
            ? ([...paras.slice(0, pi).map((p) => p.text), para.text].join(' ').split(laterFullTerm)[0].match(new RegExp(`\\b${escRe(base)}s?\\b`, 'g')) || []).length
            : 0;
          acronymErrors.push({
            categoryId: 'acronyms',
            acronymBase: base,
            location: loc,
            original: code,
            explanation: laterFullTerm
              ? `Acronym "${code}" is used ${usesBefore > 1 ? `${usesBefore} times ` : ''}before "${laterFullTerm}" is spelled out, and the full term is never followed by "(${code})".`
              : `Acronym "${code}" is used ${totalOccurrences} times without being defined at first mention.`,
            correction: laterFullTerm
              ? `Define "${laterFullTerm} (${code})" at its first use, then use "${code}".`
              : `Spell out the full term followed by "(${code})" upon first use.`,
            deduction: acronymPts,
          });
        }
      } else if (para.index < defs[0].paraIdx && !penalizedAcronymBases.has(base)) {
        // Abstract vs. Introduction nuance:
        // - If defined in Introduction -> 0 pts waiver.
        // - If defined late (Body/Discussion) and also used in a non-Abstract section before definition -> defer to that non-Abstract section (do not penalize Abstract).
        if (waiveAbstractToIntro && sec === 'abstract') {
          if (defs[0].section === 'introduction') continue;
          if (hasLaterNonAbstractUse(defs[0].paraIdx)) continue;
        }
        undefinedReported.add(base);
        penalizedAcronymBases.add(base);
        acronymErrors.push({
          categoryId: 'acronyms',
          acronymBase: base,
          location: loc,
          original: code,
          explanation: `Acronym "${code}" is used at ${loc} before it is defined at ${defs[0].location}.`,
          correction: `Move the definition "${defs[0].term} (${defs[0].form})" to the first occurrence at ${loc}.`,
          deduction: acronymPts,
        });
      }
    }
  }

  // Check inconsistent cytokine/chemical notation (e.g., "tumor necrosis factor-alpha" vs "TNF-α" vs "TNF-alpha")
  // "α" is not a word character, so the symbol form ends with a lookahead rather than \b
  // ("TNF-a" is how text read from a page picture shows the symbol)
  const tnfSymRe = /\bTNF-?(?:α|a)(?![A-Za-z0-9])/;
  const hasTnfFull = /\btumor necrosis factor[- ]alpha\b/i.test(fullTextMain);
  const hasTnfSym = tnfSymRe.test(fullTextMain);
  const hasTnfAscii = /\bTNF-?alpha\b/i.test(fullTextMain);
  if (
    !penalizedAcronymBases.has('TNF') &&
    ((hasTnfFull && hasTnfSym && !/tumor necrosis factor[- ]alpha\s*\(TNF-?(?:α|a|alpha)\)/i.test(fullTextMain)) || (hasTnfSym && hasTnfAscii))
  ) {
    penalizedAcronymBases.add('TNF');
    const firstSymPara = paras.find((p) => tnfSymRe.test(p.text));
    acronymErrors.push({
      categoryId: 'acronyms',
      acronymBase: 'TNF',
      location: firstSymPara
        ? `${sectionLabel(sectionCheck.paragraphSections[firstSymPara.index])} (Paragraph ${firstSymPara.index + 1})`
        : 'Across manuscript',
      original: 'Mixed forms of TNF-α / tumor necrosis factor-alpha',
      explanation: hasTnfFull
        ? 'Writes "tumor necrosis factor-alpha" without "(TNF-α)", then uses "TNF-α".'
        : 'Inconsistent abbreviation/symbol usage for tumor necrosis factor-alpha without a clear initial definition.',
      correction: 'Define "tumor necrosis factor-alpha (TNF-α)" once on first use and use "TNF-α" consistently thereafter.',
      deduction: acronymPts,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. INTERNAL WRITING & FORMATTING CONSISTENCY
  // Locked BIOS 200 standard:
  // - KEEP: alternating *et al.* italics (-1), duplicated paragraphs/sections (-1.5)
  // - WAIVE (0 pts, comment-only tips): US/UK spelling mixing, hyphenation mixing,
  //   straight vs curly apostrophes, ordinals (3rd vs third).
  // ---------------------------------------------------------------------------
  // a) Alternating *et al.* vs et al. (Section 3 exception!)
  const etAlItalics = checkEtAlItalicConsistency(split.manuscriptParagraphs, sectionCheck.paragraphSections);
  if (etAlItalics.isAlternating) {
    consistencyErrors.push({
      categoryId: 'writing_consistency',
      location: `Italicized (${etAlItalics.italicizedCount}×) vs. non-italicized (${etAlItalics.nonItalicizedCount}×)`,
      original: 'Alternates between *et al.* and et al.',
      explanation: 'Inconsistent italicization of "et al." across the paper. Per BIOS 200 guidelines, either consistently italicized (*et al.*) or consistently non-italicized (et al.) is accepted, but alternating incurs a deduction.',
      correction: 'Italicize all occurrences consistently as *et al.* (preferred) or leave all non-italicized.',
      deduction: etAlAlternatingPts,
    });
  }

  // b) US vs. UK spelling inconsistency -> WAIVED (0 pts, comment-only tip)
  for (const pair of US_UK_SPELLING_PAIRS) {
    const usCount = (fullTextMain.match(new RegExp(`\\b${pair.us}\\b`, 'gi')) || []).length;
    const ukCount = (fullTextMain.match(new RegExp(`\\b${pair.uk}\\b`, 'gi')) || []).length;
    if (usCount > 0 && ukCount > 0) {
      const tip = {
        categoryId: 'writing_consistency',
        location: 'Across manuscript',
        original: `"${pair.us}" (${usCount}×) and "${pair.uk}" (${ukCount}×)`,
        explanation: polishTipPts === 0
          ? `Tip (0 pts): US/UK spelling mixes "${pair.us}" and "${pair.uk}" within the same paper.`
          : `US/UK spelling mixes "${pair.us}" and "${pair.uk}" within the same paper.`,
        correction: `Use American English ("${pair.us}") consistently throughout.`,
        deduction: polishTipPts,
        isTip: polishTipPts === 0,
      };
      consistencyErrors.push(tip);
      if (polishTipPts === 0) styleTips.push(tip);
    }
  }

  // c) Hyphenation mixing -> WAIVED (0 pts, comment-only tip)
  for (const pair of HYPHENATION_PAIRS) {
    const hCount = (fullTextMain.match(new RegExp(`\\b${pair.hyphen}\\b`, 'gi')) || []).length;
    const sCount = (fullTextMain.match(new RegExp(`\\b${pair.solid}\\b`, 'gi')) || []).length;
    if (hCount > 0 && sCount > 0) {
      const tip = {
        categoryId: 'writing_consistency',
        location: 'Across manuscript',
        original: `"${pair.hyphen}" (${hCount}×) and "${pair.solid}" (${sCount}×)`,
        explanation: polishTipPts === 0
          ? `Tip (0 pts): Hyphenation mixes "${pair.hyphen}" and "${pair.solid}".`
          : `Hyphenation mixes "${pair.hyphen}" and "${pair.solid}".`,
        correction: `Use "${pair.hyphen}" consistently throughout the paper.`,
        deduction: polishTipPts,
        isTip: polishTipPts === 0,
      };
      consistencyErrors.push(tip);
      if (polishTipPts === 0) styleTips.push(tip);
    }
  }

  // d) Straight vs curly apostrophes -> WAIVED (0 pts, comment-only tip)
  const straightApos = (fullTextMain.match(/'/g) || []).length;
  const curlyApos = (fullTextMain.match(/’/g) || []).length;
  if (straightApos >= 3 && curlyApos >= 3) {
    const tip = {
      categoryId: 'writing_consistency',
      location: 'Across manuscript',
      original: `${straightApos} straight (') vs. ${curlyApos} curly (’) apostrophes`,
      explanation: polishTipPts === 0
        ? 'Tip (0 pts): Straight and curly apostrophes are mixed across sections.'
        : 'Straight and curly apostrophes are mixed across sections.',
      correction: 'Standardize all apostrophes and quotation marks consistently across the document.',
      deduction: polishTipPts,
      isTip: polishTipPts === 0,
    };
    consistencyErrors.push(tip);
    if (polishTipPts === 0) styleTips.push(tip);
  }

  // e) Ordinals ("3rd" vs "third") -> WAIVED (0 pts, comment-only tip)
  const hasShortOrdinal = /\b(?:1st|2nd|3rd|4th)\b/.test(fullTextMain);
  const hasWordOrdinal = /\b(?:first|second|third)\s+(?:trimester|month|week|theme)\b/i.test(fullTextMain);
  if (hasShortOrdinal && hasWordOrdinal) {
    const matchOrd = fullTextMain.match(/\b(?:1st|2nd|3rd|4th)\s+\w+/i)?.[0] || '3rd';
    const tip = {
      categoryId: 'writing_consistency',
      location: 'Across manuscript',
      original: `"${matchOrd}" vs. spelled-out ordinals ("first/second/third")`,
      explanation: polishTipPts === 0
        ? 'Tip (0 pts): Alternates between abbreviated ordinals (e.g., "3rd") and spelled-out ordinals (e.g., "first trimester").'
        : 'Alternates between abbreviated ordinals (e.g., "3rd") and spelled-out ordinals (e.g., "first trimester").',
      correction: 'Spell out ordinals consistently in formal scientific prose (e.g., "third trimester").',
      deduction: polishTipPts,
      isTip: polishTipPts === 0,
    };
    consistencyErrors.push(tip);
    if (polishTipPts === 0) styleTips.push(tip);
  }

  // f) Near-verbatim duplicated paragraphs across sections -> KEPT at -1.5 per duplicated block!
  //    Consecutive paragraphs pasted together (a 2-paragraph Discussion repeated under "Conclusion") are one
  //    duplicated section: -1.5 once, charged where the copy sits.
  const longParas = paras.filter((p) => p.text.split(/\s+/).length >= 25);
  const dupPairs = [];
  for (let i = 0; i < longParas.length; i += 1) {
    for (let j = i + 1; j < longParas.length; j += 1) {
      const sim = jaccardWords(longParas[i].text, longParas[j].text);
      if (sim >= 0.72) dupPairs.push({ a: longParas[i], b: longParas[j], sim, ai: i, bi: j });
    }
  }
  const dupBlocks = [];
  for (const pair of dupPairs) {
    const block = dupBlocks.find((bl) => {
      const last = bl[bl.length - 1];
      return pair.ai === last.ai + 1 && pair.bi === last.bi + 1;
    });
    if (block) block.push(pair);
    else dupBlocks.push([pair]);
  }
  for (const block of dupBlocks) {
    const first = block[0];
    const last = block[block.length - 1];
    const secOf = (p) => sectionLabel(sectionCheck.paragraphSections[p.index]);
    const range = (x, y) => (x.index === y.index ? `Paragraph ${x.index + 1}` : `Paragraphs ${x.index + 1}–${y.index + 1}`);
    const words = block.reduce((n, pr) => n + pr.b.text.split(/\s+/).length, 0);
    const avgSim = Math.round((block.reduce((s, pr) => s + pr.sim, 0) / block.length) * 100);
    consistencyErrors.push({
      categoryId: 'writing_consistency',
      // The copy (later position) first, so the deduction lands in the section that repeats earlier text
      location: `${secOf(first.b)} (${range(first.b, last.b)}) repeats ${secOf(first.a)} (${range(first.a, last.a)})`,
      sectionId: sectionCheck.paragraphSections[first.b.index],
      original: `"${first.b.text.slice(0, 95)}…"`,
      explanation: `Near-verbatim duplicated paragraph${block.length > 1 ? 's' : ''}: ${block.length > 1 ? `${block.length} paragraphs (~${words} words)` : `a paragraph (~${words} words)`} repeated (${avgSim}% word overlap) from another part of the paper.`,
      correction: 'Remove the duplicated block and ensure each section appears once.',
      deduction: dupParaPts,
    });
  }

  // ---------------------------------------------------------------------------
  // 4. "PROVE" / "PROVED" / "PROVEN" OVERSTATEMENT SCANNER (paper-wide cap)
  // ---------------------------------------------------------------------------
  const proveFindings = scanProveLanguage(
    split.manuscriptParagraphs,
    sectionCheck.paragraphSections,
    layer1.quotes?.permittedBiblicalQuotes || [],
  );

  const deductedCount =
    spellingErrors.filter((e) => (e.deduction || 0) > 0).length +
    acronymErrors.filter((e) => (e.deduction || 0) > 0).length +
    consistencyErrors.filter((e) => (e.deduction || 0) > 0).length +
    (proveFindings.length > 0 ? 1 : 0);

  return {
    spellingErrors,
    acronymErrors,
    consistencyErrors,
    styleTips,
    proveFindings,
    etAlItalics,
    definedAcronyms: [...definedAcronyms.values()].map((defs) => ({
      acronym: defs[0].form,
      term: defs[0].term,
      definitionsCount: defs.length,
    })),
    totalIssues: deductedCount,
  };
}
