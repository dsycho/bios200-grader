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
        italicLocations.push(`${sec} (¶${para.index + 1})`);
      } else {
        nonItalicizedCount += 1;
        plainLocations.push(`${sec} (¶${para.index + 1})`);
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

export function runWritingConsistencyAnalysis(layer1, layer2) {
  const { split, sectionCheck } = layer1;
  const paras = split.manuscriptParagraphs.filter((p) => sectionCheck.paragraphSections[p.index] !== 'header');

  const spellingErrors = [];
  const acronymErrors = [];
  const consistencyErrors = [];

  // ---------------------------------------------------------------------------
  // 1. SPELLING & TYPOGRAPHICAL ERRORS
  // ---------------------------------------------------------------------------
  for (const para of paras) {
    const loc = `${sectionLabel(sectionCheck.paragraphSections[para.index])} (¶${para.index + 1})`;

    // a) Known misspellings / typos
    for (const rule of COMMON_TYPOS) {
      rule.wrong.lastIndex = 0;
      let m;
      while ((m = rule.wrong.exec(para.text)) !== null) {
        spellingErrors.push({
          categoryId: 'spelling_typos',
          location: loc,
          original: m[0],
          explanation: `${rule.note}: "${m[0]}" is misspelled.`,
          correction: rule.right,
          deduction: 0.25,
        });
      }
    }

    // b) Accidentally duplicated consecutive words (e.g., "the the", "in in")
    const dupWordRe = /\b(the|a|an|in|of|to|and|or|is|are|was|were|that|for|with|on|at|by|as|be|from|this|these|have|has)\s+\1\b/gi;
    let dm;
    while ((dm = dupWordRe.exec(para.text)) !== null) {
      spellingErrors.push({
        categoryId: 'spelling_typos',
        location: loc,
        original: dm[0],
        explanation: `Accidentally duplicated word ("${dm[0]}").`,
        correction: dm[1],
        deduction: 0.25,
      });
    }

    // c) Missing space after sentence period or comma before word (excluding decimals, initials, URLs, abbreviations)
    const missingSpaceRe = /([a-z]{3,})\.([A-Z][a-z]{2,})/g;
    let sm;
    while ((sm = missingSpaceRe.exec(para.text)) !== null) {
      spellingErrors.push({
        categoryId: 'spelling_typos',
        location: loc,
        original: sm[0],
        explanation: `Missing space after period in "${sm[0]}".`,
        correction: `${sm[1]}. ${sm[2]}`,
        deduction: 0.25,
      });
    }

    // d) Period placed BEFORE parenthetical citation AND another period after (e.g., "emotions. (Singh et al., 2023).")
    const doublePeriodCitRe = /\.\s+(\([A-Z][A-Za-z'’-]+[^()]{2,80}(?:19|20)\d{2}[a-z]?\))\./g;
    let dpm;
    while ((dpm = doublePeriodCitRe.exec(para.text)) !== null) {
      spellingErrors.push({
        categoryId: 'spelling_typos',
        location: loc,
        original: dpm[0].trim(),
        explanation: `Stray period before parenthetical citation ("${dpm[0].trim()}") — the sentence period should appear only once after the closing parenthesis.`,
        correction: ` ${dpm[1]}.`,
        deduction: 0.25,
      });
    }
  }

  // e) Misspelled author names in orphan citations that are 1–2 edits away from a bibliography author
  for (const orphan of layer2.crossCheck.orphanCitations) {
    if (!orphan.firstAuthorNorm || orphan.firstAuthorNorm.length < 4) continue;
    for (const ref of layer2.references) {
      if (!ref.firstAuthorNorm) continue;
      if (orphan.firstAuthorNorm === ref.firstAuthorNorm) continue;
      const dist = levenshtein(orphan.firstAuthorNorm, ref.firstAuthorNorm);
      if (dist > 0 && dist <= 2 && (!orphan.year || !ref.year || orphan.year === ref.year)) {
        spellingErrors.push({
          categoryId: 'spelling_typos',
          location: `${sectionLabel(orphan.section)} (¶${orphan.paragraphIndex + 1})`,
          original: orphan.fullParen,
          explanation: `Likely misspelled author surname "${orphan.firstAuthor}" (bibliography lists "${ref.firstAuthorLast}").`,
          correction: orphan.fullParen.replace(orphan.firstAuthor, ref.firstAuthorLast),
          deduction: 0.5,
        });
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. ACRONYM & ABBREVIATION INCONSISTENCIES
  // ---------------------------------------------------------------------------
  const fullTextMain = paras.map((p) => p.text).join('\n\n');
  // Keyed by the singular base form so "(SCFAs)" and later "SCFA" count as one acronym.
  const definedAcronyms = new Map(); // base acr -> [{ term, form, location, section, paraIdx }]
  const acronymBase = (acr) => acr.replace(/s$/, '');
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Match definitions: "postpartum depression (PPD)", "short-chain fatty acids (SCFAs)", "Hypothalamic-Pituitary-Adrenal (HPA)"
  // Also match comma-appositive definitions like "brain-derived neurotrophic factor, BDNF,"
  const defParenRe = /([A-Za-z][A-Za-z\-’']+(?:\s+[A-Za-z][A-Za-z\-’']+){1,6})\s*\(([A-Z][A-Z0-9\-]{1,7}s?)\)/g;
  const defCommaRe = /([A-Za-z][A-Za-z\-’']+(?:\s+[A-Za-z][A-Za-z\-’']+){2,5}),\s+([A-Z]{3,6}),/g;

  for (const para of paras) {
    const sec = sectionCheck.paragraphSections[para.index];
    const loc = `${sectionLabel(sec)} (¶${para.index + 1})`;

    const recordDef = (rawTerm, acr, defEnd) => {
      // Trim leading stop-words like "of ", "for ", "called ", "the "
      const words = rawTerm.trim().split(/\s+/);
      const acrClean = acronymBase(acr);
      const neededWords = Math.min(words.length, Math.max(2, acrClean.length + 1));
      // Pick trailing words whose initials align best with acronym
      let bestTerm = words.slice(-Math.min(words.length, acrClean.length)).join(' ');
      for (let len = 2; len <= neededWords; len += 1) {
        const candidate = words.slice(-len).join(' ');
        const cleanedCand = candidate.replace(/^(?:the|a|an|of|for|in|called|with|and|or)\s+/i, '');
        if (cleanedCand && cleanedCand[0].toUpperCase() === acrClean[0]) {
          bestTerm = cleanedCand;
          break;
        }
      }
      bestTerm = bestTerm.replace(/^(?:the|a|an|of|for|in|called|with|and|or)\s+/i, '').trim();
      // Count hyphenated parts as words: "Hypothalamic-Pituitary-Adrenal (HPA)" is a valid definition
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
      recordDef(m[1], m[2], m.index + m[0].length);
    }
  }

  for (const [base, defs] of definedAcronyms.entries()) {
    const acr = defs[0].form; // display the acronym as the student first wrote it
    // Check repeated definitions inside main body (allow 1 in Abstract + 1 in main body per scientific convention)
    const nonAbstractDefs = defs.filter((d) => d.section !== 'abstract');
    if (nonAbstractDefs.length >= 2) {
      acronymErrors.push({
        categoryId: 'acronyms',
        location: nonAbstractDefs.map((d) => d.location).join('; '),
        original: `${nonAbstractDefs[0].term} (${acr}) defined ${nonAbstractDefs.length} times in body`,
        explanation: `Acronym "${acr}" is defined repeatedly (${nonAbstractDefs.length} times after Abstract) without justification.`,
        correction: `Define "${nonAbstractDefs[0].term} (${acr})" once at first mention in the main text, then use "${acr}" consistently.`,
        deduction: 0.5,
      });
    }

    // Count subsequent uses of acronym vs full term AFTER first definition (including later in the same paragraph)
    const firstDef = defs[0];
    const afterTermAnchor = nonAbstractDefs[0] || firstDef;

    const getTextAfterDef = (anchor) => {
      const chunks = [];
      for (const p of paras) {
        if (p.index < anchor.paraIdx) continue;
        if (p.index === anchor.paraIdx) {
          // Text after the definition itself, whether written "term (ACR)" or "term, ACR,"
          chunks.push(p.text.slice(anchor.defEnd));
        } else {
          // Ignore standalone headings when counting full-term alternation
          if (p.text.length < 110 && !p.text.endsWith('.')) continue;
          chunks.push(p.text);
        }
      }
      return chunks.join('\n');
    };

    const laterTextAll = getTextAfterDef(firstDef);
    // Singular and plural uses ("SCFA" / "SCFAs") both count as uses of the defined acronym
    const acrUsesLater = (laterTextAll.match(new RegExp(`\\b${escRe(base)}s?\\b`, 'g')) || []).length;

    const laterTextAnchor = getTextAfterDef(afterTermAnchor);
    const termEsc = afterTermAnchor.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const fullTermUsesLater = (laterTextAnchor.match(new RegExp(`\\b${termEsc}\\b`, 'gi')) || []).length;

    if (acrUsesLater === 0 && fullTermUsesLater === 0 && paras.length > firstDef.paraIdx + 2) {
      acronymErrors.push({
        categoryId: 'acronyms',
        location: firstDef.location,
        original: `${firstDef.term} (${acr})`,
        explanation: `Acronym "${acr}" is introduced at ${firstDef.location} but never used anywhere else in the paper.`,
        correction: `Omit the unused abbreviation "(${acr})" unless "${acr}" is used multiple times later.`,
        deduction: 0.25,
      });
    } else if (fullTermUsesLater >= 3 && acrUsesLater >= 1) {
      acronymErrors.push({
        categoryId: 'acronyms',
        location: `Multiple paragraphs after ${afterTermAnchor.location}`,
        original: `Alternates between "${afterTermAnchor.term}" (${fullTermUsesLater}×) and "${acr}" (${acrUsesLater}×)`,
        explanation: `Unnecessarily alternates between the full term "${afterTermAnchor.term}" and its established abbreviation "${acr}" after definition.`,
        correction: `Use "${acr}" consistently after defining "${afterTermAnchor.term} (${acr})" on first use.`,
        deduction: 0.5,
      });
    }
  }

  // Check for undefined non-universal acronyms (3–6 uppercase letters, e.g., EPDS, BDNF, HPA used before definition)
  const undefinedReported = new Set();
  for (const para of paras) {
    const sec = sectionCheck.paragraphSections[para.index];
    const loc = `${sectionLabel(sec)} (¶${para.index + 1})`;
    const acrRe = /\b([A-Z]{3,6})\b/g;
    let am;
    while ((am = acrRe.exec(para.text)) !== null) {
      const code = am[1];
      if (UNIVERSAL_ACRONYMS.has(code) || undefinedReported.has(code)) continue;
      // Ignore if this acronym is a known journal or Scripture or all-caps heading word
      if (/^(?:THE|AND|FOR|WITH|FROM|THAT|THIS|HAVE|INTO|NOT|ARE|BUT|ALL|CAN|MAY|ONE|TWO|NEW|OUR|GOD|LORD|STUDY|THEME|PAPER|TABLE|NOTE)$/.test(code)) {
        continue;
      }
      const defs = definedAcronyms.get(code);
      if (!defs) {
        // Only flag if used at least twice (or clearly a clinical/bio scale like EPDS, BDNF, HPA, LPS, SCFA, CSF)
        const totalOccurrences = (fullTextMain.match(new RegExp(`\\b${code}\\b`, 'g')) || []).length;
        if (totalOccurrences >= 2) {
          undefinedReported.add(code);
          acronymErrors.push({
            categoryId: 'acronyms',
            location: loc,
            original: code,
            explanation: `Acronym "${code}" is used ${totalOccurrences} times without being defined at first mention.`,
            correction: `Spell out the full term followed by "(${code})" upon first use.`,
            deduction: 0.5,
          });
        }
      } else if (para.index < defs[0].paraIdx) {
        undefinedReported.add(code);
        acronymErrors.push({
          categoryId: 'acronyms',
          location: loc,
          original: code,
          explanation: `Acronym "${code}" is used at ${loc} before it is defined at ${defs[0].location}.`,
          correction: `Move the definition "${defs[0].term} (${defs[0].form})" to the first occurrence at ${loc}.`,
          deduction: 0.5,
        });
      }
    }
  }

  // Check inconsistent cytokine/chemical notation (e.g., "tumor necrosis factor-alpha" vs "TNF-α" vs "TNF-alpha")
  const hasTnfFull = /\btumor necrosis factor[- ]alpha\b/i.test(fullTextMain);
  const hasTnfSym = /\bTNF-?α\b/.test(fullTextMain);
  const hasTnfAscii = /\bTNF-?alpha\b/i.test(fullTextMain);
  if ((hasTnfFull && hasTnfSym && !/tumor necrosis factor[- ]alpha\s*\(TNF-?α\)/i.test(fullTextMain)) || (hasTnfSym && hasTnfAscii)) {
    acronymErrors.push({
      categoryId: 'acronyms',
      location: 'Across manuscript',
      original: 'Mixed forms of TNF-α / tumor necrosis factor-alpha',
      explanation: 'Inconsistent abbreviation/symbol usage for tumor necrosis factor-alpha without a clear initial definition.',
      correction: 'Define "tumor necrosis factor-alpha (TNF-α)" once on first use and use "TNF-α" consistently thereafter.',
      deduction: 0.5,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. INTERNAL WRITING & FORMATTING CONSISTENCY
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
      deduction: 1,
    });
  }

  // b) US vs. UK spelling inconsistency within the same paper
  for (const pair of US_UK_SPELLING_PAIRS) {
    const usCount = (fullTextMain.match(new RegExp(`\\b${pair.us}\\b`, 'gi')) || []).length;
    const ukCount = (fullTextMain.match(new RegExp(`\\b${pair.uk}\\b`, 'gi')) || []).length;
    if (usCount > 0 && ukCount > 0) {
      consistencyErrors.push({
        categoryId: 'writing_consistency',
        location: 'Across manuscript',
        original: `"${pair.us}" (${usCount}×) and "${pair.uk}" (${ukCount}×)`,
        explanation: `Inconsistent US/UK spelling: mixes "${pair.us}" and "${pair.uk}" within the same paper.`,
        correction: `Use American English ("${pair.us}") consistently throughout.`,
        deduction: 0.5,
      });
    }
  }

  // c) Inconsistent hyphenation of the same scientific term
  for (const pair of HYPHENATION_PAIRS) {
    const hCount = (fullTextMain.match(new RegExp(`\\b${pair.hyphen}\\b`, 'gi')) || []).length;
    const sCount = (fullTextMain.match(new RegExp(`\\b${pair.solid}\\b`, 'gi')) || []).length;
    if (hCount > 0 && sCount > 0) {
      consistencyErrors.push({
        categoryId: 'writing_consistency',
        location: 'Across manuscript',
        original: `"${pair.hyphen}" (${hCount}×) and "${pair.solid}" (${sCount}×)`,
        explanation: `Inconsistent hyphenation of the same scientific term ("${pair.hyphen}" vs. "${pair.solid}").`,
        correction: `Use "${pair.hyphen}" consistently throughout the paper.`,
        deduction: 0.5,
      });
    }
  }

  // d) Mixed straight vs curly apostrophes/quotes across paragraphs (copy-paste inconsistency)
  const straightApos = (fullTextMain.match(/'/g) || []).length;
  const curlyApos = (fullTextMain.match(/’/g) || []).length;
  if (straightApos >= 3 && curlyApos >= 3) {
    consistencyErrors.push({
      categoryId: 'writing_consistency',
      location: 'Across manuscript',
      original: `${straightApos} straight (') vs. ${curlyApos} curly (’) apostrophes`,
      explanation: 'Inconsistent typography: mixes straight and curly apostrophes across sections (often introduced by pasting text from different editors).',
      correction: 'Standardize all apostrophes and quotation marks consistently across the document.',
      deduction: 0.5,
    });
  }

  // e) Ordinal / numerical inconsistency (e.g., "3rd trimester" vs "first trimester" / "third")
  const hasShortOrdinal = /\b(?:1st|2nd|3rd|4th)\b/.test(fullTextMain);
  const hasWordOrdinal = /\b(?:first|second|third)\s+(?:trimester|month|week|theme)\b/i.test(fullTextMain);
  if (hasShortOrdinal && hasWordOrdinal) {
    const matchOrd = fullTextMain.match(/\b(?:1st|2nd|3rd|4th)\s+\w+/i)?.[0] || '3rd';
    consistencyErrors.push({
      categoryId: 'writing_consistency',
      location: 'Across manuscript',
      original: `"${matchOrd}" vs. spelled-out ordinals ("first/second/third")`,
      explanation: 'Inconsistent numerical formatting: alternates between abbreviated ordinals (e.g., "3rd") and spelled-out ordinals (e.g., "first trimester").',
      correction: 'Spell out ordinals consistently in formal scientific prose (e.g., "third trimester").',
      deduction: 0.25,
    });
  }

  // f) Near-verbatim duplicated paragraphs across sections (e.g., Discussion pasted verbatim into Conclusion)
  const longParas = paras.filter((p) => p.text.split(/\s+/).length >= 25);
  const seenDupPairs = new Set();
  for (let i = 0; i < longParas.length; i += 1) {
    for (let j = i + 1; j < longParas.length; j += 1) {
      const sim = jaccardWords(longParas[i].text, longParas[j].text);
      if (sim >= 0.72) {
        const key = `${longParas[i].index}-${longParas[j].index}`;
        if (!seenDupPairs.has(key)) {
          seenDupPairs.add(key);
          consistencyErrors.push({
            categoryId: 'writing_consistency',
            location: `${sectionLabel(sectionCheck.paragraphSections[longParas[i].index])} (¶${longParas[i].index + 1}) & ${sectionLabel(sectionCheck.paragraphSections[longParas[j].index])} (¶${longParas[j].index + 1})`,
            original: `"${longParas[j].text.slice(0, 95)}…"`,
            explanation: `Near-verbatim duplicated paragraph (${Math.round(sim * 100)}% word overlap) repeated across two sections of the manuscript.`,
            correction: 'Remove the duplicated block and ensure Discussion/Conclusion appears once in its designated section.',
            deduction: 1,
          });
        }
      }
    }
  }

  return {
    spellingErrors,
    acronymErrors,
    consistencyErrors,
    etAlItalics,
    definedAcronyms: [...definedAcronyms.values()].map((defs) => ({
      acronym: defs[0].form,
      term: defs[0].term,
      definitionsCount: defs.length,
    })),
    totalIssues: spellingErrors.length + acronymErrors.length + consistencyErrors.length,
  };
}
