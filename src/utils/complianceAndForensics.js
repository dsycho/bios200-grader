/**
 * Layer 1: Compliance, Bibliography Splitting, Section Presence,
 * Direct Quotation Scanner (flagging scientific quotes, permitting Biblical quotes),
 * and File Forensics (100% client-side).
 */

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
  };
}
