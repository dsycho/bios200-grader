/**
 * Layer 1: Compliance, Bibliography Splitting, Section Presence,
 * Direct Quotation Scanner (flagging scientific quotes, permitting Biblical quotes),
 * and File Forensics (100% client-side).
 */

import { resolveGradingStandard } from '../data/gradingStandard.js';

const BIB_HEADING_REGEX = /^(?:\d+\.?\s*)?(?:bibliography|literature\s+cited|references|works\s+cited|cited\s+literature|reference\s+list)\s*:?$/i;

const SECTION_PATTERNS = [
  { id: 'abstract', label: 'Abstract', regex: /^(?:\d+\.?\s*)?abstract\b/i },
  { id: 'introduction', label: 'Introduction', regex: /^(?:\d+\.?\s*)?introduction\b/i },
  { id: 'body', label: 'Body Paragraphs (Themes 1 & 2)', regex: /^(?:\d+\.?\s*)?(?:body\b|theme\s*1\b|theme\s*2\b|literature\s+review\b|thematic\s+analysis\b)/i },
  { id: 'discussion', label: 'Discussion / Conclusion', regex: /^(?:\d+\.?\s*)?(?:discussion(?:\s*(?:\/|and|&)\s*conclusion)?|conclusion(?:\s*(?:\/|and|&)\s*discussion)?|conclusions)\b/i },
  { id: 'faith_science', label: 'Faith & Science Integration', regex: /^(?:\d+\.?\s*)?(?:faith\s*(?:&|and)\s*science(?:\s+integration)?|faith\s+integration|biblical\s+integration|scripture\s+integration|christian\s+worldview|integration)\b/i },
];

export const SCRIPTURE_BOOK_REGEX = /\b(?:Genesis|Gen\.?|Exodus|Exod\.?|Leviticus|Numbers|Deuteronomy|Deut\.?|Joshua|Judges|Ruth|1\s*Samuel|2\s*Samuel|1\s*Kings|2\s*Kings|1\s*Chronicles|2\s*Chronicles|Ezra|Nehemiah|Esther|Job|Psalms?|Ps\.?|Proverbs|Prov\.?|Ecclesiastes|Eccl\.?|Song\s+of\s+Solomon|Isaiah|Isa\.?|Jeremiah|Jer\.?|Lamentations|Ezekiel|Ezek\.?|Daniel|Dan\.?|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Matt\.?|Mark|Luke|John|Acts|Romans|Rom\.?|1\s*Corinthians|2\s*Corinthians|1\s*Cor\.?|2\s*Cor\.?|Galatians|Gal\.?|Ephesians|Eph\.?|Philippians|Phil\.?|Colossians|Col\.?|1\s*Thessalonians|2\s*Thessalonians|1\s*Timothy|2\s*Timothy|Titus|Philemon|Hebrews|Heb\.?|James|1\s*Peter|2\s*Peter|1\s*John|2\s*John|3\s*John|Jude|Revelation|Rev\.?)\s+\d{1,3}\s*:\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?/i;

export function countWords(text) {
  if (!text) return 0;
  const cleaned = text
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .trim();
  if (!cleaned) return 0;
  const tokens = cleaned.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

export function splitIntoParagraphs(rawText, paragraphMeta = null) {
  if (Array.isArray(paragraphMeta) && paragraphMeta.length > 0) {
    return paragraphMeta.map((p, index) => ({
      index,
      text: p.text,
      hasHangingIndent: p.hasHangingIndent ?? null,
      highlightColor: p.highlightColor ?? null,
      italicSpans: p.italicSpans ?? null,
      isHeading: p.isHeading ?? null,
    }));
  }

  return (rawText || '')
    .split(/\n\s*\n+/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((text, index) => ({
      index,
      text,
      hasHangingIndent: null,
      highlightColor: null,
      italicSpans: null,
    }));
}

/**
 * Automatically splits main manuscript from Bibliography/Literature Cited,
 * honoring a manual paragraph index override when set by the instructor.
 */
export function splitManuscriptAndBibliography(paragraphs, manualSplitIndex = null) {
  let detectedIndex = -1;

  // Scan from end backwards so an incidental mention in prose doesn't falsely trigger
  for (let i = paragraphs.length - 1; i >= 0; i -= 1) {
    const trimmed = paragraphs[i].text.trim();
    if (trimmed.length <= 60 && BIB_HEADING_REGEX.test(trimmed)) {
      detectedIndex = i;
      break;
    }
  }

  // Fallback: detect first paragraph in last 40% that looks like a formatted reference entry
  if (detectedIndex === -1 && paragraphs.length > 4) {
    const startSearch = Math.floor(paragraphs.length * 0.55);
    for (let i = startSearch; i < paragraphs.length; i += 1) {
      const t = paragraphs[i].text.trim();
      if (/^[A-Z][A-Za-z'’-]+,\s+[A-Z]\.(?:[A-Z]\.)?.*\b(?:19|20)\d{2}\b/.test(t)) {
        detectedIndex = i;
        break;
      }
    }
  }

  const effectiveIndex =
    manualSplitIndex !== null && manualSplitIndex >= 0 && manualSplitIndex <= paragraphs.length
      ? manualSplitIndex
      : detectedIndex;

  const hasBibliography = effectiveIndex !== -1 && effectiveIndex < paragraphs.length;
  const manuscriptParagraphs = hasBibliography ? paragraphs.slice(0, effectiveIndex) : paragraphs;
  const bibliographyParagraphs = hasBibliography ? paragraphs.slice(effectiveIndex) : [];

  const manuscriptText = manuscriptParagraphs.map((p) => p.text).join('\n\n');
  const bibliographyText = bibliographyParagraphs.map((p) => p.text).join('\n\n');

  return {
    detectedSplitIndex: detectedIndex,
    effectiveSplitIndex: effectiveIndex,
    isManualOverride: manualSplitIndex !== null,
    hasBibliography,
    manuscriptParagraphs,
    bibliographyParagraphs,
    manuscriptText,
    bibliographyText,
    manuscriptWordCount: countWords(manuscriptText),
    bibliographyWordCount: countWords(bibliographyText),
    totalWordCount: countWords(manuscriptText) + countWords(bibliographyText),
  };
}

/**
 * Detects presence of all 6 required BIOS200 sections and assigns each paragraph to a section.
 */
export function detectSections(splitResult) {
  const { manuscriptParagraphs, bibliographyParagraphs, hasBibliography } = splitResult;
  const found = {
    abstract: false,
    introduction: false,
    body: false,
    discussion: false,
    faith_science: false,
    bibliography: hasBibliography && bibliographyParagraphs.length > 1,
  };

  let currentSection = 'header';
  const paragraphSections = {};
  let themeHeadingsCount = 0;

  // A descriptive theme heading (e.g. "Urban Runoff and Fungal Diversity") has no keyword,
  // so recognize it by shape: flagged as a heading by the parser, or a short title-like line before a body paragraph.
  const isDescriptiveHeading = (para, idx) => {
    const t = para.text.trim();
    if (t.length > 220 || /[.!?]$/.test(t) || !/^[A-Z0-9]/.test(t)) return false;
    if (para.isHeading) return true;
    const words = t.split(/\s+/).length;
    const next = manuscriptParagraphs[idx + 1];
    return t.length <= 150 && !t.includes('(') && words >= 2 && words <= 20 && Boolean(next) && next.text.trim().length > 300;
  };

  manuscriptParagraphs.forEach((para, idx) => {
    const trimmed = para.text.trim();
    const isShortHeading = trimmed.length <= 110 && !trimmed.endsWith('.');
    let matchedPattern = false;

    if (isShortHeading) {
      for (const pat of SECTION_PATTERNS) {
        if (pat.regex.test(trimmed)) {
          matchedPattern = true;
          currentSection = pat.id;
          found[pat.id] = true;
          if (/theme\s*[12]/i.test(trimmed)) {
            themeHeadingsCount += 1;
          }
          break;
        }
      }
    }

    if (!matchedPattern && (currentSection === 'introduction' || currentSection === 'body') && isDescriptiveHeading(para, idx)) {
      currentSection = 'body';
      found.body = true;
      themeHeadingsCount += 1;
    } else if (matchedPattern || isShortHeading) {
      // handled above (or a short line that is not a section heading)
    } else if (/^abstract\s*[:.—-]/i.test(trimmed)) {
      currentSection = 'abstract';
      found.abstract = true;
    } else if (/^introduction\s*[:.—-]/i.test(trimmed)) {
      currentSection = 'introduction';
      found.introduction = true;
    } else if (/^(?:faith\s*(?:&|and)\s*science|faith\s+integration\s*[:.—-]|biblical\s+integration\s*[:.—-])/i.test(trimmed)) {
      currentSection = 'faith_science';
      found.faith_science = true;
    } else if (/^(?:discussion|conclusions?)(?:\s*(?:\/|and|&)\s*(?:discussion|conclusions?))?\s*[:.—-]/i.test(trimmed)) {
      // Inline label at the start of a paragraph, e.g. "Conclusion:Theme one examined..."
      currentSection = 'discussion';
      found.discussion = true;
    }

    // Secondary heuristic: if no explicit Body heading, detect substantial paragraphs between Introduction and Discussion
    if (currentSection === 'introduction' && !isShortHeading) {
      // Keep tracking; if there are many paragraphs after intro heading without a Body heading, still keep section label accurate
    }

    paragraphSections[para.index] = currentSection;
  });

  // Fallback body detection if paper had explicit Themes or >6 content paragraphs after Introduction
  if (!found.body) {
    const introIdx = manuscriptParagraphs.findIndex((p) => paragraphSections[p.index] === 'introduction');
    const discIdx = manuscriptParagraphs.findIndex((p) => paragraphSections[p.index] === 'discussion');
    if (introIdx !== -1 && (discIdx === -1 ? manuscriptParagraphs.length - introIdx : discIdx - introIdx) >= 5) {
      found.body = true;
    }
  }

  for (const para of bibliographyParagraphs) {
    paragraphSections[para.index] = 'bibliography';
  }

  const sectionsList = [
    { id: 'abstract', label: '1. Abstract', present: found.abstract },
    { id: 'introduction', label: '2. Introduction', present: found.introduction },
    { id: 'body', label: '3. Body Paragraphs (Themes 1 & 2)', present: found.body, themeHeadingsCount },
    { id: 'discussion', label: '4. Discussion / Conclusion', present: found.discussion },
    { id: 'faith_science', label: '5. Faith & Science Integration', present: found.faith_science },
    { id: 'bibliography', label: '6. Bibliography / Literature Cited', present: found.bibliography },
  ];

  const missingSections = sectionsList.filter((s) => !s.present).map((s) => s.label);

  return {
    sections: sectionsList,
    missingSections,
    allPresent: missingSections.length === 0,
    paragraphSections,
  };
}

/**
 * Scans manuscript paragraphs for direct quotations.
 * - Flags direct quotes in scientific sections (Abstract, Introduction, Body, Discussion) as academic integrity violations.
 * - Permits Biblical quotations inside Faith & Science Integration (marks them as permitted, zero penalty).
 */
export function scanDirectQuotations(manuscriptParagraphs, paragraphSections) {
  const scientificQuotes = [];
  const permittedBiblicalQuotes = [];

  // Match straight or curly double-quoted spans (up to 1500 chars to capture extended block quotes)
  const quoteRegex = /["“]([^"”\n]{8,1500})["”]/g;

  for (const para of manuscriptParagraphs) {
    const section = paragraphSections[para.index] || 'body';
    let match;
    quoteRegex.lastIndex = 0;

    while ((match = quoteRegex.exec(para.text)) !== null) {
      const inner = match[1].trim();
      const wordsInQuote = countWords(inner);
      // Skip short 1–2 word scare-quoted biological terms like "leaky gut" or "gut-brain axis"
      if (wordsInQuote < 3) continue;

      const contextStart = Math.max(0, match.index - 80);
      const contextEnd = Math.min(para.text.length, match.index + match[0].length + 80);
      const surroundingContext = para.text.slice(contextStart, contextEnd);

      // In the Faith section the verse reference often comes well before the quote ("Paul in 1 Corinthians 12:26,
      // writing to ..., states: “If one member suffers...”"), so look further back for the reference there
      const scriptureContext =
        section === 'faith_science'
          ? para.text.slice(Math.max(0, match.index - 250), contextEnd)
          : surroundingContext;
      const hasScriptureRef =
        SCRIPTURE_BOOK_REGEX.test(scriptureContext) ||
        /\b(?:ESV|NIV|NASB|KJV|NLT|NRSV|CSB|Scripture|Bible|biblical|Lord|God|Creator|Psalmist|Paul\s+writes)\b/i.test(surroundingContext);

      const isBiblicalPermitted = section === 'faith_science' && hasScriptureRef;

      // Attempt to identify cited source near a scientific quote
      // The source of a quote is the citation that follows it in the same sentence, or else the nearest one before it
      const citationPattern = /\(([A-Z][A-Za-z'’-]+(?:\s+(?:and\s+[A-Z][A-Za-z'’-]+|et\s+al\.?))?,?\s*(?:19|20)\d{2}[a-z]?)\)/g;
      const quoteEnd = match.index + match[0].length;
      const restOfSentence = para.text.slice(quoteEnd, quoteEnd + 200).split(/[.!?]["”’)]?\s+(?=[A-Z“"])/)[0];
      const citationsBefore = [...para.text.slice(contextStart, match.index).matchAll(citationPattern)];
      const citationNear = [...restOfSentence.matchAll(citationPattern)][0] || citationsBefore[citationsBefore.length - 1] || null;

      // A short uncited phrase in quotation marks (e.g. can just "shake it off.") is a figure of speech,
      // not a quotation from a scientific source
      if (!isBiblicalPermitted && wordsInQuote <= 5 && !citationNear) continue;

      const entry = {
        paragraphIndex: para.index,
        section,
        quote: match[0],
        innerText: inner,
        wordCount: wordsInQuote,
        startOffset: match.index,
        endOffset: match.index + match[0].length,
        associatedSource: citationNear ? citationNear[1] : null,
        permitted: isBiblicalPermitted,
        kind: isBiblicalPermitted ? 'biblical' : 'scientific',
      };

      if (isBiblicalPermitted) {
        permittedBiblicalQuotes.push(entry);
      } else {
        scientificQuotes.push(entry);
      }
    }
  }

  return {
    scientificQuotes,
    permittedBiblicalQuotes,
  };
}

/**
 * Inspects file metadata (.docx / .pdf) and raw text for forensic anomalies,
 * hidden zero-width characters, smart-quote/em-dash inconsistencies, and leftover markdown.
 */
export function analyzeFileForensics(metadata = {}, fullText = '', manuscriptWordCount = 0) {
  const anomalies = [];

  if (metadata?.fileType === 'docx') {
    const mins = metadata.totalTimeMinutes;
    const rev = metadata.revision;

    if (mins !== null && mins !== undefined) {
      if (manuscriptWordCount >= 1800 && mins < 15) {
        anomalies.push({
          severity: 'high',
          code: 'low_edit_time',
          label: 'Extremely Low Document Edit Time',
          detail: `${manuscriptWordCount.toLocaleString()} words recorded with only ${mins} minute(s) of Word editing time (typical natural drafting > 60 min).`,
        });
      } else if (manuscriptWordCount >= 1200 && mins < 10) {
        anomalies.push({
          severity: 'high',
          code: 'low_edit_time',
          label: 'Very Low Document Edit Time',
          detail: `${manuscriptWordCount.toLocaleString()} words with only ${mins} minute(s) of recorded editing time.`,
        });
      }
    }

    if (rev !== null && rev !== undefined && rev <= 1 && manuscriptWordCount >= 1000) {
      anomalies.push({
        severity: 'moderate',
        code: 'single_revision',
        label: 'Single Revision Count',
        detail: `Document revision count is ${rev} for a ${manuscriptWordCount.toLocaleString()}-word paper, consistent with a single-paste or export workflow.`,
      });
    }

    if (metadata.created && metadata.modified) {
      const createdMs = Date.parse(metadata.created);
      const modifiedMs = Date.parse(metadata.modified);
      if (Number.isFinite(createdMs) && Number.isFinite(modifiedMs)) {
        const diffSec = Math.abs(modifiedMs - createdMs) / 1000;
        if (diffSec <= 120 && manuscriptWordCount >= 1000) {
          anomalies.push({
            severity: 'high',
            code: 'timestamp_compression',
            label: 'Created & Modified Timestamps Seconds Apart',
            detail: `Created (${metadata.created}) and Modified (${metadata.modified}) timestamps differ by only ${Math.round(diffSec)} seconds.`,
          });
        }
      }
    }
  } else if (metadata?.fileType === 'pdf') {
    if (metadata.created && metadata.modified && metadata.created === metadata.modified) {
      anomalies.push({
        severity: 'low',
        code: 'pdf_single_export',
        label: 'PDF Export Metadata Note',
        detail: 'Creation and modification timestamps are identical (normal for PDF exports; rely on text and source verification rather than PDF timestamps alone).',
      });
    }
  }

  // Hidden characters detection
  const hiddenChars = [];
  const zeroWidthRegex = /[\u200B\u200C\u200D\uFEFF\u2060]/g;
  const zwMatches = [...(fullText || '').matchAll(zeroWidthRegex)];
  if (zwMatches.length > 0) {
    const codePoints = [...new Set(zwMatches.map((m) => `U+${m[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`))];
    hiddenChars.push({
      type: 'zero_width',
      count: zwMatches.length,
      codePoints,
      detail: `Found ${zwMatches.length} invisible zero-width character(s) (${codePoints.join(', ')}), often introduced by web/chat copy-paste.`,
    });
    anomalies.push({
      severity: 'moderate',
      code: 'zero_width_chars',
      label: 'Invisible Zero-Width Characters Detected',
      detail: `${zwMatches.length} hidden character(s) (${codePoints.join(', ')}) embedded in document text.`,
    });
  }

  // Leftover markdown artifacts
  const markdownMatches = [];
  const mdBold = [...(fullText || '').matchAll(/\*\*[^*\n]{2,80}\*\*/g)];
  const mdHeadings = [...(fullText || '').matchAll(/(?:^|\n)#{2,4}\s+[^\n]+/g)];
  for (const m of mdBold) markdownMatches.push({ kind: 'markdown_bold', text: m[0], index: m.index });
  for (const m of mdHeadings) markdownMatches.push({ kind: 'markdown_heading', text: m[0].trim(), index: m.index });

  if (markdownMatches.length > 0) {
    anomalies.push({
      severity: 'high',
      code: 'leftover_markdown',
      label: 'Leftover Markdown Formatting Artifacts',
      detail: `Detected ${markdownMatches.length} raw Markdown token(s) (e.g., ${markdownMatches.slice(0, 3).map((m) => `"${m.text}"`).join(', ')}) typical of unedited LLM copy-paste.`,
    });
  }

  // Quote & em-dash typography consistency
  const straightDouble = ((fullText || '').match(/"/g) || []).length;
  const curlyDouble = ((fullText || '').match(/[“”]/g) || []).length;
  const emDashes = ((fullText || '').match(/—/g) || []).length;
  const emDashPer1000 = manuscriptWordCount > 0 ? Math.round((emDashes / manuscriptWordCount) * 10000) / 10 : 0;

  const typographyNotes = [];
  // OCR cannot reliably tell straight from curly quote marks, so the mix is not a signal for papers read from pictures
  if (straightDouble > 0 && curlyDouble > 0 && metadata?.textSource !== 'ocr') {
    typographyNotes.push({
      kind: 'mixed_quotes',
      detail: `Mixed straight (${straightDouble}) and curly/smart (${curlyDouble}) quotation marks, suggesting pasted passages from mixed sources.`,
    });
    anomalies.push({
      severity: 'low',
      code: 'mixed_quotes',
      label: 'Mixed Straight & Smart Quotation Marks',
      detail: `${straightDouble} straight quotes mixed with ${curlyDouble} curly quotes.`,
    });
  }
  if (emDashPer1000 >= 6 && emDashes >= 10) {
    typographyNotes.push({
      kind: 'em_dash_density',
      detail: `Elevated em-dash frequency (${emDashes} total; ${emDashPer1000} per 1,000 words).`,
    });
  }

  return {
    metadata,
    anomalies,
    hiddenChars,
    markdownArtifacts: markdownMatches,
    typographyStats: {
      straightDouble,
      curlyDouble,
      emDashes,
      emDashPer1000,
    },
    typographyNotes,
  };
}

export function runLayer1Analysis(paper, config, manualSplitIndex = null) {
  const paragraphs = splitIntoParagraphs(paper.rawText, paper.paragraphMeta);
  const split = splitManuscriptAndBibliography(paragraphs, manualSplitIndex);
  const sectionCheck = detectSections(split);
  const quotes = scanDirectQuotations(split.manuscriptParagraphs, sectionCheck.paragraphSections);
  const forensics = analyzeFileForensics(paper.metadata, paper.rawText, split.manuscriptWordCount);

  const wordCountDeficit = Math.max(0, config.minWords - split.manuscriptWordCount);

  return {
    paragraphs,
    split,
    wordCountMeetsMin: split.manuscriptWordCount >= config.minWords,
    wordCountDeficit,
    sectionCheck,
    quotes,
    forensics,
    // Text read from page pictures (OCR): accented letters and similar shapes can be misread
    readFromPictures: paper.metadata?.textSource === 'ocr',
  };
}

const DEFINITION_RE =
  /\b(?:is|are)\s+(?:defined\s+as|caused\s+by|characteri[sz]ed\s+by|known\s+as|referred\s+to\s+as|an?\s+(?:type|form|group|class|kind|family)\s+of)\b|\brefers?\s+to\b|,\s+a\s+process\s+(?:where|in\s+which|by\s+which|that|of)\b/i;

const TURNITIN_BRIDGE_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'by', 'with', 'from', 'and', 'or', 'as', 'is', 'are', 'was',
  'were', 'be', 'it', 'its', 'this', 'that', 'than',
]);

// Standard technical/statistical tokens and generic biology boilerplate excluded from the consecutive non-technical word count
const TECHNICAL_STAT_TOKENS = new Set([
  'p', 'ci', 'sd', 'se', 'sem', 'n', 'r', 'f', 't', 'z', 'df', 'or', 'hr', 'rr', 'smd', 'md', 'iqr', 'anova',
  'mg', 'kg', 'ml', 'ul', 'um', 'nm', 'mm', 'cm', 'mmol', 'umol', 'kcal', 'bmi', 'dna', 'rna', 'mrna', 'pcr', 'qpcr',
  'elisa', 'western', 'blot', 'scfa', 'scfas', 'cns', 'ens', 'bbb', 'hpa', 'bdnf', 'tnf', 'il', 'ifn', 'nf', 'lps',
  'apoe', 'apoe3', 'apoe4', 'tlr2', 'tlr4', 'hdac', 'ros', 'gf', 'spf', 'ad', 'pd', 'ppd', 'pcos', 'asd', 'ms', 'tbi',
  'microglia', 'microglial', 'cytokine', 'cytokines', 'macrophage', 'macrophages', 'neuroinflammation',
  'neuroinflammatory', 'microbiota', 'microbiome', 'metabolite', 'metabolites', 'acetate', 'butyrate', 'propionate',
  'amyloid', 'tau', 'tauopathy', 'cortisol', 'serotonin', 'dopamine', 'insulin', 'glucose', 'hippocampus', 'hippocampal',
  'synaptic', 'mitochondrial', 'epigenetic', 'homeostasis', 'dysbiosis', 'commensal', 'prebiotic', 'probiotic',
  'statistically', 'significant', 'significance', 'confidence', 'interval', 'intervals', 'randomized', 'randomised',
  'controlled', 'trial', 'trials', 'placebo', 'double-blind', 'double', 'blind', 'meta-analysis', 'meta', 'analysis',
  'systematic', 'cohort', 'cross-sectional', 'longitudinal', 'observational', 'retrospective', 'prospective',
  'baseline', 'control', 'intervention', 'participants', 'subjects', 'patients', 'rodent', 'rodents', 'murine', 'mice',
  'in', 'vitro', 'vivo', 'ex', 'et', 'al', 'versus', 'vs', 'mean', 'median', 'standard', 'deviation', 'error', 'odds',
  'hazard', 'risk', 'ratio', 'variance', 'correlation', 'regression', 'multivariate', 'univariate', 'parametric',
]);

const GENERIC_BOILERPLATE_PHRASES = [
  /\bshort[-\s]chain fatty acids?\b/gi,
  /\bblood[-\s]brain barrier\b/gi,
  /\bcentral nervous system\b/gi,
  /\bhypothalamic[-\s]pituitary[-\s]adrenal(?:\s+axis)?\b/gi,
  /\bbrain[-\s]derived neurotrophic factor\b/gi,
  /\bgut[-\s]brain axis\b/gi,
  /\bmicrobiota[-\s]gut[-\s]brain axis\b/gi,
  /\brandomi[sz]ed controlled trials?\b/gi,
  /\bsystematic review and meta[-\s]analysis\b/gi,
  /\bstatistically significant(?:ly)?\b/gi,
  /\b\d+%\s*confidence intervals?\b/gi,
  /\bstandard deviations?\b/gi,
  /\bbody mass index\b/gi,
  /\bpostpartum depression\b/gi,
  /\balzheimer['’]?s disease\b/gi,
  /\bparkinson['’]?s disease\b/gi,
  /\bpolycystic ovar(?:ian|y) syndrome\b/gi,
  /\bdouble[-\s]blind\s+placebo[-\s]controlled\b/gi,
  /\bin\s+(?:vitro|vivo)\b/gi,
  // Study-design boilerplate (statistical / methods phrasing)
  /\b(?:exercise|control|placebo|treatment|intervention|experimental|comparison|sham)\s+groups?\b/gi,
  /\b(?:randomly\s+)?(?:assigned|allocated|divided|randomi[sz]ed)\s+(?:in)?to\b/gi,
  /\b(?:participants|subjects|patients|women|mothers)\s+in\s+the\b/gi,
  // Official names of instruments and reports ("Beck Depression Inventory")
  /\b(?:[A-Z][a-z]+\s+){1,5}(?:Scale|Questionnaire|Inventory|Index|Survey|Enquiry|Inquiry|Database|Registry)\b/g,
];

// Official nomenclature written with its acronym: "Soil organic carbon (SOC)" — the words the
// acronym stands for, and the acronym
function markAcronymTerms(text, mask) {
  const re = /\(([A-Z][A-Za-z0-9-]{1,8})\)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const letters = m[1].replace(/[^A-Z]/g, '').length || m[1].length;
    const before = text.slice(0, m.index);
    const words = [...before.matchAll(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)].slice(-letters);
    if (words.length === 0) continue;
    for (let i = words[0].index; i < m.index + m[0].length; i += 1) mask[i] = 1;
  }
}

function isTechnicalOrStatWord(normWord) {
  if (!normWord) return true;
  if (/^\d+(?:[.,:/%-]\d+)*%?$/.test(normWord)) return true; // numbers, percentages, p-values
  if (TECHNICAL_STAT_TOKENS.has(normWord)) return true;
  return false;
}

function tokenizeForOverlap(text, excludeSpans = []) {
  // Mask out excluded spans (Scripture quotes, already-flagged scientific quotes), Scripture references & parenthetical citations
  const chars = [...text];
  for (const sp of excludeSpans) {
    const start = Math.max(0, sp.startOffset ?? 0);
    const end = Math.min(chars.length, sp.endOffset ?? 0);
    for (let i = start; i < end; i += 1) chars[i] = ' ';
  }
  const scriptureRe = new RegExp(SCRIPTURE_BOOK_REGEX.source, 'gi');
  const masked = chars
    .join('')
    .replace(scriptureRe, (m) => ' '.repeat(m.length))
    .replace(/\([^)]*(?:19|20)\d{2}[a-z]?[^)]*\)/g, (m) => ' '.repeat(m.length));

  // Mark generic biology/statistical boilerplate character positions
  const boilerplateMask = new Uint8Array(masked.length);
  for (const re of GENERIC_BOILERPLATE_PHRASES) {
    re.lastIndex = 0;
    let bm;
    while ((bm = re.exec(masked)) !== null) {
      for (let i = bm.index; i < bm.index + bm[0].length; i += 1) boilerplateMask[i] = 1;
    }
  }
  markAcronymTerms(masked, boilerplateMask);

  const tokens = [];
  const wordRe = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
  let m;
  while ((m = wordRe.exec(masked)) !== null) {
    const raw = m[0];
    const norm = raw.toLowerCase().replace(/^['’-]+|['’-]+$/g, '');
    if (!norm) continue;
    const isBoilerplate = boilerplateMask[m.index] === 1;
    tokens.push({
      raw,
      norm,
      start: m.index,
      end: m.index + raw.length,
      isTechnical: isBoilerplate || isTechnicalOrStatWord(norm),
    });
  }
  return tokens;
}

/**
 * Deterministic BIOS 200 contextual word-span originality scanner against fetched CrossRef/OpenAlex abstracts.
 * Thresholds and deductions are driven by LOCKED_GRADING_STANDARD.originality:
 * - Excludes bibliographies, headers, Scripture quotes & references, already-flagged scientific quotes,
 *   standard technical/statistical terms, and generic biology boilerplate.
 * - < floorWords (10) consecutive non-technical words: 0 pts (incidental overlap, not deducted).
 * - 10–14 consecutive non-technical words (patchwriting): -0.5.
 * - 15+ consecutive non-technical words (verbatim copying): 0/2 on Voice & Originality (or -1.5 to -2.0 in Body).
 */
export function scanAbstractWordSpans(
  manuscriptParagraphs = [],
  paragraphSections = {},
  quotes = {},
  references = [],
  verifications = {},
  config = null,
) {
  const std = resolveGradingStandard(config);
  const floorWords = std.originality.floorWords ?? 10;
  const verbatimMinWords = std.originality.verbatimMinWords ?? 15;
  const patchDeduction = std.originality.patchwritingDeduction ?? 0.5;
  const verbatimDeduction = std.originality.verbatimDeduction ?? 2.0;

  const abstractSources = [];
  for (const ref of references || []) {
    const v = verifications?.[ref.id];
    const abs = v?.abstract;
    if (!abs || typeof abs !== 'string' || abs.length < 60) continue;
    const absTokens = tokenizeForOverlap(abs);
    if (absTokens.length < floorWords) continue;

    // Build 5-gram seed index for fast, exact maximal contiguous match search
    const index = new Map();
    for (let i = 0; i <= absTokens.length - 5; i += 1) {
      const key = `${absTokens[i].norm}|${absTokens[i + 1].norm}|${absTokens[i + 2].norm}|${absTokens[i + 3].norm}|${absTokens[i + 4].norm}`;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(i);
    }

    abstractSources.push({
      refId: ref.id,
      sourceLabel: `${ref.firstAuthorLast || ref.id} (${ref.year || 'n.d.'})`,
      tokens: absTokens,
      index,
    });
  }

  if (abstractSources.length === 0) return [];

  const quotesByPara = new Map();
  for (const q of [...(quotes?.permittedBiblicalQuotes || []), ...(quotes?.scientificQuotes || [])]) {
    if (!quotesByPara.has(q.paragraphIndex)) quotesByPara.set(q.paragraphIndex, []);
    quotesByPara.get(q.paragraphIndex).push(q);
  }

  const findings = [];

  for (const para of manuscriptParagraphs) {
    const section = paragraphSections[para.index] || 'body';
    if (section === 'header' || section === 'bibliography' || para.isHeading) continue;

    const paraTokens = tokenizeForOverlap(para.text, quotesByPara.get(para.index) || []);
    if (paraTokens.length < floorWords) continue;

    const paraMatches = [];

    for (const src of abstractSources) {
      let i = 0;
      while (i <= paraTokens.length - 5) {
        const key = `${paraTokens[i].norm}|${paraTokens[i + 1].norm}|${paraTokens[i + 2].norm}|${paraTokens[i + 3].norm}|${paraTokens[i + 4].norm}`;
        const hits = src.index.get(key);
        if (!hits) {
          i += 1;
          continue;
        }

        let bestLen = 0;
        for (const startAbs of hits) {
          let len = 5;
          while (
            i + len < paraTokens.length &&
            startAbs + len < src.tokens.length &&
            paraTokens[i + len].norm === src.tokens[startAbs + len].norm
          ) {
            len += 1;
          }
          if (len > bestLen) bestLen = len;
        }

        if (bestLen >= floorWords) {
          const spanTokens = paraTokens.slice(i, i + bestLen);
          const nonTechnicalCount = spanTokens.filter((t) => !t.isTechnical).length;
          if (nonTechnicalCount >= floorWords) {
            const startChar = spanTokens[0].start;
            const endChar = spanTokens[spanTokens.length - 1].end;
            const severity = nonTechnicalCount >= verbatimMinWords ? 'verbatim' : 'patchwriting';
            paraMatches.push({
              paragraphIndex: para.index,
              section,
              sourceRefId: src.refId,
              sourceLabel: src.sourceLabel,
              totalMatchedWords: bestLen,
              nonTechnicalWords: nonTechnicalCount,
              startOffset: startChar,
              endOffset: endChar,
              passage: para.text.slice(startChar, endChar).trim(),
              severity,
              deduction: severity === 'verbatim' ? verbatimDeduction : patchDeduction,
            });
          }
          i += bestLen;
        } else {
          i += 1;
        }
      }
    }

    // Deduplicate overlapping matches within the same paragraph (keep longest non-technical span)
    paraMatches.sort((a, b) => b.nonTechnicalWords - a.nonTechnicalWords || a.startOffset - b.startOffset);
    const kept = [];
    for (const m of paraMatches) {
      const overlaps = kept.some((k) => m.startOffset < k.endOffset && m.endOffset > k.startOffset);
      if (!overlaps) kept.push(m);
    }
    findings.push(...kept);
  }

  return findings;
}


/**
 * Applies the 10-word floor to the matches Turnitin highlighted in a similarity report
 * (paper.metadata.turnitinMatches, read from the report's highlights).
 * - Each highlighted piece is found in the paper to learn its section and paragraph.
 * - Excluded: the bibliography, the header/title, Scripture (quotes or verse references in Faith & Science),
 *   and anything already graded as a direct quotation.
 * - Counts highlighted words that are not technical/statistical terms or citations.
 *   15+ = copied sentence (verbatim deduction); 10–14 = patchwriting (-0.5); under 10 = no penalty unless 75%+ of
 *   the passage matches (structural mirroring, -0.5). (Previously 10–14 was flagged for paraphrase review, or the
 *   patchwriting deduction when the standard says so); under 10 = incidental (no flag).
 */
export function scanTurnitinMatches(
  manuscriptParagraphs = [],
  paragraphSections = {},
  quotes = {},
  turnitinMatches = [],
  config = null,
) {
  const std = resolveGradingStandard(config);
  const o = std.originality;
  if (!Array.isArray(turnitinMatches) || turnitinMatches.length === 0) return [];
  const norm = (w) => w.toLowerCase().replace(/[’']/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  const paraTokens = manuscriptParagraphs.map((p) => ({
    para: p,
    tokens: [...p.text.matchAll(/\S+/g)].map((m) => ({ n: norm(m[0]), start: m.index, end: m.index + m[0].length })).filter((t) => t.n),
  }));
  const quoteSpans = [...(quotes?.permittedBiblicalQuotes || []), ...(quotes?.scientificQuotes || [])];

  const findings = [];
  for (const match of turnitinMatches) {
    for (const piece of match.pieces || []) {
      const words = String(piece.text || '').split(/\s+/).filter(Boolean);
      const hits = String(piece.hits || '1'.repeat(words.length));
      const pieceNorm = words.map(norm);
      // Where in the paper: the paragraph sharing the longest run of consecutive words with the piece
      let best = null;
      for (const pt of paraTokens) {
        for (let i = 0; i < pt.tokens.length; i += 1) {
          for (let j = 0; j < pieceNorm.length; j += 1) {
            if (!pieceNorm[j] || pt.tokens[i].n !== pieceNorm[j]) continue;
            let len = 0;
            while (i + len < pt.tokens.length && j + len < pieceNorm.length && pt.tokens[i + len].n === pieceNorm[j + len]) len += 1;
            if (!best || len > best.len) best = { pt, i, j, len };
          }
        }
      }
      if (!best || best.len < Math.max(3, Math.ceil(pieceNorm.filter(Boolean).length * 0.4))) continue;
      const { para } = best.pt;
      const section = paragraphSections[para.index] || 'body';
      if (section === 'header' || section === 'bibliography' || para.isHeading) continue;

      // The piece's character span in the paragraph
      const startTok = Math.max(0, best.i - best.j);
      const endTok = Math.min(best.pt.tokens.length - 1, startTok + words.length - 1);
      const startOffset = best.pt.tokens[startTok].start;
      const endOffset = best.pt.tokens[endTok].end;
      const passage = para.text.slice(startOffset, endOffset);

      const inQuote = quoteSpans.some(
        (q) => q.paragraphIndex === para.index && startOffset < (q.endOffset ?? 0) && endOffset > (q.startOffset ?? 0),
      );
      if (inQuote) continue;
      if (section === 'faith_science' && new RegExp(SCRIPTURE_BOOK_REGEX.source, 'i').test(passage)) continue;

      // Highlighted words that are not technical terms, numbers, or citations
      const tokens = tokenizeForOverlap(words.join(' '));
      const wordStarts = [];
      let pos = 0;
      for (const w of words) {
        wordStarts.push(pos);
        pos += w.length + 1;
      }
      const wordOf = (charIdx) => {
        let k = 0;
        while (k + 1 < wordStarts.length && wordStarts[k + 1] <= charIdx) k += 1;
        return k;
      };
      const counted = new Set();
      for (const t of tokens) {
        const k = wordOf(t.start);
        if (!t.isTechnical && hits[k] === '1') counted.add(k);
      }
      const nonTechnicalWords = counted.size;
      if (nonTechnicalWords < o.patchwritingMinWords) continue;
      // Verbatim copying needs one unbroken highlighted run; pieces separated by changed content words are
      // patchwriting. A gap of up to 2 unhighlighted numbers or short function words ("at 3") doesn't break a run.
      const bridgeable = (w) => /^[\d.,%>=<±–-]+$/.test(w) || TURNITIN_BRIDGE_WORDS.has(norm(w));
      let longestRun = 0;
      let run = 0;
      let gap = 0;
      for (let k = 0; k < words.length; k += 1) {
        if (hits[k] !== '1') {
          gap += 1;
          if (!bridgeable(words[k]) || gap > 2) run = 0;
          continue;
        }
        gap = 0;
        if (counted.has(k)) run += 1;
        longestRun = Math.max(longestRun, run);
      }
      // 15+ consecutive: verbatim. 10–14: patchwriting. Under 10: no penalty unless 75%+ of the passage's words
      // match the source (structural mirroring)
      const matchedShare = words.length > 0 ? [...hits.slice(0, words.length)].filter((h) => h === '1').length / words.length : 0;
      const mirrorShare = o.structuralMirroringShare ?? 0.75;
      const severity =
        longestRun >= o.verbatimMinWords
          ? 'verbatim'
          : longestRun >= o.patchwritingMinWords
            ? 'patchwriting'
            : matchedShare >= mirrorShare
              ? 'mirroring'
              : 'short_overlap';
      // A basic definition ("X is caused by…", "…, a process where…") under the verbatim length is checked against
      // the source before it is charged: a note, not a deduction
      const sentenceStart = Math.max(para.text.lastIndexOf('. ', startOffset), para.text.lastIndexOf('? ', startOffset)) + 1;
      const sentenceEndAt = para.text.slice(endOffset).search(/[.!?](?=\s|$)/);
      const sentence = para.text.slice(sentenceStart, sentenceEndAt < 0 ? para.text.length : endOffset + sentenceEndAt + 1);
      const isDefinition = severity !== 'verbatim' && DEFINITION_RE.test(sentence);
      // Two or more whole sentences copied in a row is also an academic-integrity flag
      const copiedSentences = severity === 'verbatim' ? (passage.match(/[.!?](?=\s|$)/g) || []).length : 0;
      findings.push({
        source: 'turnitin',
        matchNumber: match.number,
        paragraphIndex: para.index,
        section,
        sourceLabel: `Turnitin match #${match.number}`,
        totalMatchedWords: piece.matchedWords,
        nonTechnicalWords,
        longestCopiedRun: longestRun,
        startOffset,
        endOffset,
        passage: passage.trim(),
        matchedShare,
        integrityFlag: copiedSentences >= 2,
        isDefinition,
        severity: isDefinition ? 'definition' : severity,
        deduction: isDefinition
          ? 0
          : severity === 'verbatim'
            ? o.verbatimDeduction
            : severity === 'patchwriting'
              ? o.turnitinPatchwritingFlagOnly === false
                ? o.patchwritingDeduction
                : 0
              : severity === 'mirroring'
                ? (o.structuralMirroringDeduction ?? 0.5)
                : 0,
        flagOnly:
          isDefinition ||
          severity === 'short_overlap' ||
          (severity === 'patchwriting' && o.turnitinPatchwritingFlagOnly !== false),
      });
    }
  }
  // One finding per spot: a piece repeated under two badge numbers counts once (the longer reading)
  findings.sort((a, b) => b.nonTechnicalWords - a.nonTechnicalWords);
  const kept = [];
  for (const f of findings) {
    if (!kept.some((k) => k.paragraphIndex === f.paragraphIndex && f.startOffset < k.endOffset && f.endOffset > k.startOffset)) kept.push(f);
  }
  return kept.sort((a, b) => a.paragraphIndex - b.paragraphIndex || a.startOffset - b.startOffset);
}
