/**
 * Layer 4a: Local Stylometry & Signals for Human Review (100% client-side).
 * Frames all indicators transparently as Low / Moderate / High Review Priority
 * with concrete evidence — never displays a bare AI percentage.
 */

import { VERIFICATION_STATUS } from './sourceVerifier.js';

const AI_ACADEMIC_CLICHES = [
  'delve into',
  'delves into',
  'delving into',
  'rich tapestry',
  'intricate tapestry',
  'tapestry of',
  'testament to',
  'plays a pivotal role',
  'play a pivotal role',
  'pivotal role in',
  'multifaceted',
  'is paramount',
  'of paramount importance',
  'underscore the importance',
  'underscores the importance',
  'underscoring the importance',
  'intricate interplay',
  'complex interplay',
  'ever-evolving landscape',
  'rapidly evolving landscape',
  'in conclusion, this review has explored',
  'in summary, this paper has',
  'it is important to note that',
  'it is worth noting that',
  'paves the way for',
  'pave the way for',
  'shed light on',
  'sheds light on',
  'holistic understanding',
  'realm of',
  'beacon of hope',
  'foster a deeper understanding',
  'a nuanced understanding',
  'far-reaching implications',
  'cannot be overstated',
];

const FAITH_SCIENCE_CLICHES = [
  'fearfully and wonderfully made',
  'god\'s amazing design',
  'science and faith are not in conflict',
  'science and religion are not in conflict',
  'proves god exists',
  'ultimate designer',
  'masterpiece of creation',
  'god\'s intricate blueprint',
  'points directly to a creator',
  'truly awe-inspiring reminder',
  'as christian scientists, we are called',
];

function splitSentences(text) {
  if (!text) return [];
  const cleaned = text
    .replace(/\bet\s+al\./gi, 'et al')
    .replace(/\b(?:Dr|Mr|Ms|Mrs|Prof|Fig|vs|e\.g|i\.e|Vol|No|pp|St|Rev|Gen|Ps|Prov|Rom|Cor|Col)\./gi, (m) => m.slice(0, -1))
    .replace(/\b[A-Z]\./g, (m) => m[0]);

  return cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 3);
}

function stats(values) {
  if (!values.length) return { mean: 0, sd: 0, cv: 0, min: 0, max: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  const sd = Math.sqrt(variance);
  const cv = mean > 0 ? sd / mean : 0;
  return {
    mean: Math.round(mean * 10) / 10,
    sd: Math.round(sd * 10) / 10,
    cv: Math.round(cv * 100) / 100,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

export function runStylometryAnalysis(layer1, layer2, verifications = {}, writingConsistency = null) {
  const { split, sectionCheck, forensics } = layer1;
  const proseParagraphs = split.manuscriptParagraphs.filter((p) => {
    const sec = sectionCheck.paragraphSections[p.index];
    return sec !== 'header' && p.text.split(/\s+/).length >= 25;
  });

  // 1. Sentence length variance (burstiness)
  const allSentences = proseParagraphs.flatMap((p) => splitSentences(p.text));
  const sentenceLengths = allSentences.map((s) => (s.match(/[A-Za-z0-9]+/g) || []).length);
  const sentenceStats = stats(sentenceLengths);

  // Build histogram bins for sentence-length burstiness chart
  const bins = [
    { label: '1–10w', min: 1, max: 10, count: 0 },
    { label: '11–15w', min: 11, max: 15, count: 0 },
    { label: '16–20w', min: 16, max: 20, count: 0 },
    { label: '21–25w', min: 21, max: 25, count: 0 },
    { label: '26–30w', min: 26, max: 30, count: 0 },
    { label: '31–40w', min: 31, max: 40, count: 0 },
    { label: '41+w', min: 41, max: 999, count: 0 },
  ];
  for (const len of sentenceLengths) {
    const b = bins.find((bin) => len >= bin.min && len <= bin.max);
    if (b) b.count += 1;
  }

  // 2. Paragraph length uniformity (for body/prose paragraphs)
  const paraLengths = proseParagraphs.map((p) => (p.text.match(/[A-Za-z0-9]+/g) || []).length);
  const paraStats = stats(paraLengths);
  const isUniformParagraphs = paraLengths.length >= 5 && paraStats.cv < 0.16;
  const isLowBurstiness = sentenceLengths.length >= 15 && sentenceStats.cv < 0.28 && sentenceStats.sd < 8.5;

  // 3. Scan for generic AI academic clichés & Faith/Science clichés
  const clicheMatches = [];
  for (const para of split.manuscriptParagraphs) {
    const section = sectionCheck.paragraphSections[para.index] || 'body';
    const lower = para.text.toLowerCase();

    for (const phrase of AI_ACADEMIC_CLICHES) {
      let idx = lower.indexOf(phrase);
      while (idx !== -1) {
        clicheMatches.push({
          category: 'academic_ai_cliche',
          phrase: para.text.slice(idx, idx + phrase.length),
          paragraphIndex: para.index,
          section,
          startOffset: idx,
          endOffset: idx + phrase.length,
        });
        idx = lower.indexOf(phrase, idx + phrase.length);
      }
    }

    if (section === 'faith_science') {
      for (const phrase of FAITH_SCIENCE_CLICHES) {
        let idx = lower.indexOf(phrase);
        while (idx !== -1) {
          clicheMatches.push({
            category: 'faith_science_cliche',
            phrase: para.text.slice(idx, idx + phrase.length),
            paragraphIndex: para.index,
            section,
            startOffset: idx,
            endOffset: idx + phrase.length,
          });
          idx = lower.indexOf(phrase, idx + phrase.length);
        }
      }
    }
  }

  const academicCliches = clicheMatches.filter((c) => c.category === 'academic_ai_cliche');
  const faithCliches = clicheMatches.filter((c) => c.category === 'faith_science_cliche');

  // 4. Aggregate concrete Signals for Human Review (NEVER a bare AI percentage)
  const signals = [];
  let signalWeight = 0;

  // Source verification & duplicate DOI signals
  const verValues = Object.values(verifications || {});
  const verifiedCount = verValues.filter((v) => v.status === VERIFICATION_STATUS.VERIFIED).length;
  const fabricatedCount = verValues.filter((v) => v.status === VERIFICATION_STATUS.FABRICATED).length;
  const mismatchCount = verValues.filter((v) => v.status === VERIFICATION_STATUS.MISMATCH).length;
  const duplicateDoiCount = (layer2.duplicateReferences || []).length;

  if (fabricatedCount > 0) {
    signalWeight += 4;
    signals.push({
      severity: 'high',
      category: 'Source Verification',
      title: `${fabricatedCount} Confirmed Fabricated Reference(s)`,
      evidence: `${fabricatedCount} bibliography entry/entries have invalid DOIs and no matching record in CrossRef or OpenAlex.`,
    });
  }
  if (mismatchCount > 0) {
    signalWeight += 3;
    signals.push({
      severity: 'high',
      category: 'Source Verification',
      title: `${mismatchCount} Mismatched / Partially Fabricated Reference(s)`,
      evidence: `${mismatchCount} reference(s) show conflicting DOI, author, title, or publication details against live scholarly registries.`,
    });
  }
  if (duplicateDoiCount > 0) {
    signalWeight += 2.5;
    signals.push({
      severity: 'high',
      category: 'Source Verification',
      title: `${duplicateDoiCount} Duplicate DOI(s) Disguised as Separate Entries`,
      evidence: `${duplicateDoiCount} reference(s) reuse the exact DOI of another bibliography entry under different author/title details.`,
    });
  }

  // File forensics signals
  let lowEditTimeFlag = false;
  let timestampFlag = false;
  let markdownFlag = false;
  let zeroWidthFlag = false;
  let mixedQuotesFlag = false;

  for (const anom of forensics.anomalies) {
    if (anom.code === 'low_edit_time') lowEditTimeFlag = true;
    if (anom.code === 'timestamp_compression') timestampFlag = true;
    if (anom.code === 'leftover_markdown') markdownFlag = true;
    if (anom.code === 'zero_width_chars') zeroWidthFlag = true;
    if (anom.code === 'mixed_quotes') mixedQuotesFlag = true;

    if (anom.severity === 'high') {
      signalWeight += 3;
      signals.push({
        severity: 'high',
        category: 'File Forensics',
        title: anom.label,
        evidence: anom.detail,
      });
    } else if (anom.severity === 'moderate') {
      signalWeight += 1.5;
      signals.push({
        severity: 'moderate',
        category: 'File Forensics',
        title: anom.label,
        evidence: anom.detail,
      });
    }
  }

  // Writing consistency signals relevant to copy-paste / hybrid AI stitching
  const wcConsist = writingConsistency?.consistencyErrors || [];
  const dupParaCount = wcConsist.filter((e) => /Near-verbatim duplicated paragraph/i.test(e.explanation)).length;
  const usUkMixCount = wcConsist.filter((e) => /US\/UK spelling/i.test(e.explanation)).length;
  const mixedAposCount = wcConsist.filter((e) => /straight and curly apostrophes/i.test(e.explanation)).length;

  if (dupParaCount > 0) {
    signalWeight += 2;
    signals.push({
      severity: 'moderate',
      category: 'Structural Stitching',
      title: `${dupParaCount} Near-Verbatim Duplicated Block(s) Across Sections`,
      evidence: 'Substantial paragraph text is repeated nearly verbatim across two sections (consistent with unreviewed block-stitching).',
    });
  }
  if (usUkMixCount > 0 || mixedAposCount > 0) {
    signalWeight += 1;
    signals.push({
      severity: 'low',
      category: 'Paste / Paraphrase Shifts',
      title: 'Abrupt Spelling or Apostrophe Style Shifts',
      evidence: [
        usUkMixCount > 0 ? `${usUkMixCount} US/UK spelling switch(es)` : '',
        mixedAposCount > 0 ? 'mixed straight/curly apostrophes across sections' : '',
      ]
        .filter(Boolean)
        .join(' and ') + '.',
    });
  }

  // Stylometric signals
  if (isLowBurstiness) {
    signalWeight += 1.5;
    signals.push({
      severity: 'moderate',
      category: 'Stylometry',
      title: 'Low Sentence-Length Variance (Low Burstiness)',
      evidence: `Sentence length CV is ${sentenceStats.cv} (mean ${sentenceStats.mean}w, SD ${sentenceStats.sd}w across ${sentenceLengths.length} sentences).`,
    });
  }

  if (isUniformParagraphs) {
    signalWeight += 1;
    signals.push({
      severity: 'moderate',
      category: 'Stylometry',
      title: 'Unusually Uniform Paragraph Lengths',
      evidence: `Prose paragraph lengths vary narrowly (CV ${paraStats.cv}, mean ${paraStats.mean}w, SD ${paraStats.sd}w across ${paraLengths.length} paragraphs).`,
    });
  }

  if (academicCliches.length >= 4) {
    signalWeight += 2;
    signals.push({
      severity: 'moderate',
      category: 'Lexical Patterns',
      title: `${academicCliches.length} Generic AI-Associated Academic Clichés`,
      evidence: `Repeated phrases such as ${[...new Set(academicCliches.map((c) => `"${c.phrase}"`))].slice(0, 5).join(', ')}.`,
    });
  } else if (academicCliches.length >= 2) {
    signalWeight += 0.5;
    signals.push({
      severity: 'low',
      category: 'Lexical Patterns',
      title: `${academicCliches.length} Generic Academic Clichés Noted`,
      evidence: `Found ${[...new Set(academicCliches.map((c) => `"${c.phrase}"`))].join(', ')}.`,
    });
  }

  if (faithCliches.length >= 2) {
    signalWeight += 1;
    signals.push({
      severity: 'low',
      category: 'Faith & Science Depth',
      title: `${faithCliches.length} Generic Faith & Science Clichés`,
      evidence: `Detected generic phrases (${[...new Set(faithCliches.map((c) => `"${c.phrase}"`))].join(', ')}) — check for depth and contextual exegesis.`,
    });
  }

  // Determine Human Review Priority tier
  let reviewPriority = 'Low';
  if (signalWeight >= 5 || fabricatedCount > 0) {
    reviewPriority = 'High';
  } else if (signalWeight >= 2.5) {
    reviewPriority = 'Moderate';
  }

  // ---------------------------------------------------------------------------
  // 5. Structured "AI Involvement & Extent Assessment" (4 tiers — NO fake %)
  // ---------------------------------------------------------------------------
  const scoreRole = (pts) => (pts >= 4 ? 'Elevated' : pts >= 2 ? 'Moderate' : pts >= 1 ? 'Low' : 'None');

  const draftingPts =
    (lowEditTimeFlag ? 3 : 0) +
    (timestampFlag ? 2 : 0) +
    (markdownFlag ? 2 : 0) +
    (isLowBurstiness ? 1.5 : 0) +
    (isUniformParagraphs ? 1 : 0) +
    (academicCliches.length >= 4 ? 2 : academicCliches.length >= 2 ? 0.5 : 0);

  const paraphrasingPts =
    (zeroWidthFlag ? 1.5 : 0) +
    (mixedQuotesFlag || mixedAposCount > 0 ? 1 : 0) +
    (usUkMixCount > 0 ? 1 : 0) +
    (dupParaCount > 0 ? 2 : 0) +
    (layer1.quotes.scientificQuotes.length >= 2 ? 1 : 0);

  const citationPts =
    fabricatedCount * 4 +
    mismatchCount * 3 +
    duplicateDoiCount * 2.5 +
    (layer2.crossCheck.orphanCitations.length > 0 ? 1 : 0);

  const faithPts = faithCliches.length >= 3 ? 3 : faithCliches.length >= 2 ? 2 : faithCliches.length === 1 ? 1 : 0;

  const extentByRole = [
    {
      id: 'drafting',
      role: 'Drafting & Prose Generation',
      level: scoreRole(draftingPts),
      evidence:
        draftingPts === 0
          ? 'Natural sentence variation and no metadata or Markdown generation artifacts detected.'
          : [
              lowEditTimeFlag ? `very low .docx edit time (${forensics.metadata?.totalTimeMinutes} min)` : '',
              timestampFlag ? 'created/modified timestamps seconds apart' : '',
              markdownFlag ? `${forensics.markdownArtifacts.length} leftover Markdown token(s)` : '',
              isLowBurstiness ? `low sentence burstiness (CV ${sentenceStats.cv})` : '',
              isUniformParagraphs ? `uniform paragraphs (CV ${paraStats.cv})` : '',
              academicCliches.length >= 2 ? `${academicCliches.length} AI-associated academic cliché(s)` : '',
            ]
              .filter(Boolean)
              .join('; ') + '.',
    },
    {
      id: 'paraphrasing',
      role: 'Paraphrasing & Block Stitching',
      level: scoreRole(paraphrasingPts),
      evidence:
        paraphrasingPts === 0
          ? 'Consistent spelling, punctuation, and non-duplicated section structure.'
          : [
              dupParaCount > 0 ? `${dupParaCount} duplicated block(s) across sections` : '',
              zeroWidthFlag ? 'invisible zero-width copy-paste characters' : '',
              usUkMixCount > 0 ? `${usUkMixCount} US/UK spelling switch(es)` : '',
              mixedQuotesFlag || mixedAposCount > 0 ? 'mixed straight/curly quotation or apostrophe typography' : '',
              layer1.quotes.scientificQuotes.length >= 2 ? `${layer1.quotes.scientificQuotes.length} scientific direct quotes` : '',
            ]
              .filter(Boolean)
              .join('; ') + '.',
    },
    {
      id: 'citations',
      role: 'Citation & Source Authenticity',
      level: scoreRole(citationPts),
      evidence:
        citationPts === 0
          ? 'No fabricated, mismatched, or duplicate-DOI references detected.'
          : [
              fabricatedCount > 0 ? `${fabricatedCount} confirmed fabricated reference(s)` : '',
              mismatchCount > 0 ? `${mismatchCount} mismatched DOI/author record(s)` : '',
              duplicateDoiCount > 0 ? `${duplicateDoiCount} duplicate DOI(s) under separate entries` : '',
              layer2.crossCheck.orphanCitations.length > 0 ? `${layer2.crossCheck.orphanCitations.length} orphan in-text citation(s)` : '',
            ]
              .filter(Boolean)
              .join('; ') + '.',
    },
    {
      id: 'faith_science',
      role: 'Faith & Science Reflection',
      level: scoreRole(faithPts),
      evidence:
        faithPts === 0
          ? 'No generic Faith & Science clichés detected.'
          : `${faithCliches.length} generic Faith & Science cliché(s) (${[...new Set(faithCliches.map((c) => `"${c.phrase}"`))].join(', ')}).`,
    },
  ];

  // Section-by-section signal heatmap
  const sectionIds = [
    { id: 'abstract', label: 'Abstract' },
    { id: 'introduction', label: 'Introduction' },
    { id: 'body', label: 'Body (Themes 1 & 2)' },
    { id: 'discussion', label: 'Discussion / Conclusion' },
    { id: 'faith_science', label: 'Faith & Science' },
    { id: 'bibliography', label: 'Bibliography' },
  ];

  const sectionHeatmap = sectionIds.map((sec) => {
    const notes = [];
    let weight = 0;

    if (sec.id === 'bibliography') {
      if (fabricatedCount > 0) {
        weight += 4;
        notes.push(`${fabricatedCount} fabricated ref(s)`);
      }
      if (mismatchCount > 0) {
        weight += 3;
        notes.push(`${mismatchCount} mismatched ref(s)`);
      }
      if (duplicateDoiCount > 0) {
        weight += 2.5;
        notes.push(`${duplicateDoiCount} duplicate DOI(s)`);
      }
      if (layer2.crossCheck.unusedReferences.length > 0) {
        weight += 1;
        notes.push(`${layer2.crossCheck.unusedReferences.length} unused ref(s)`);
      }
    } else {
      const secCliches = clicheMatches.filter((c) => c.section === sec.id);
      const secSciQuotes = layer1.quotes.scientificQuotes.filter((q) => q.section === sec.id);
      const secOrphans = layer2.crossCheck.orphanCitations.filter((c) => c.section === sec.id);
      const secParas = split.manuscriptParagraphs.filter((p) => sectionCheck.paragraphSections[p.index] === sec.id);
      const secText = secParas.map((p) => p.text).join('\n');
      const secHasZw = /[\u200B\u200C\u200D\uFEFF\u2060]/.test(secText);
      const secHasMd = /\*\*[^*\n]{2,80}\*\*|#{2,4}\s+/.test(secText);
      const secHasDup = wcConsist.some(
        (e) =>
          /Near-verbatim duplicated paragraph/i.test(e.explanation) &&
          e.location.toLowerCase().includes(sec.label.split(' ')[0].toLowerCase()),
      );

      if (secCliches.length >= 3) {
        weight += 2;
        notes.push(`${secCliches.length} clichés`);
      } else if (secCliches.length > 0) {
        weight += 0.75;
        notes.push(`${secCliches.length} cliché(s)`);
      }
      if (secSciQuotes.length > 0) {
        weight += 1.5;
        notes.push(`${secSciQuotes.length} scientific quote(s)`);
      }
      if (secOrphans.length > 0) {
        weight += 1;
        notes.push(`${secOrphans.length} orphan cite(s)`);
      }
      if (secHasZw) {
        weight += 1.5;
        notes.push('hidden zero-width char');
      }
      if (secHasMd) {
        weight += 2.5;
        notes.push('leftover Markdown');
      }
      if (secHasDup) {
        weight += 2;
        notes.push('duplicated block');
      }
    }

    const level = weight >= 3 ? 'High' : weight >= 1.5 ? 'Notable' : weight > 0 ? 'Minor' : 'Clean';
    return {
      sectionId: sec.id,
      label: sec.label,
      level,
      notes: notes.length > 0 ? notes.join(' • ') : 'No anomalies detected',
    };
  });

  // Counter-signals favoring human authorship (essential for fairness!)
  const counterSignals = [];
  if (forensics.metadata?.fileType === 'docx' && forensics.metadata.totalTimeMinutes >= 60) {
    counterSignals.push(`Substantial Word editing time recorded (${forensics.metadata.totalTimeMinutes} min across ${forensics.metadata.revision ?? 'multiple'} revision(s)).`);
  }
  if (!isLowBurstiness && sentenceLengths.length >= 15) {
    counterSignals.push(`Natural sentence-length variation (CV ${sentenceStats.cv}, range ${sentenceStats.min}–${sentenceStats.max} words).`);
  }
  if (verifiedCount >= 6) {
    counterSignals.push(`${verifiedCount} listed references verified as real, recent peer-reviewed publications.`);
  }
  if (academicCliches.length === 0) {
    counterSignals.push('Zero common AI-associated academic clichés detected.');
  }
  if (forensics.markdownArtifacts.length === 0 && forensics.hiddenChars.length === 0) {
    counterSignals.push('No leftover Markdown syntax or invisible copy-paste zero-width characters.');
  }
  if (forensics.metadata?.isTurnitinReport) {
    counterSignals.push('Uploaded file is a Turnitin similarity report read from page images (it has no Word editing time, revision history or file details; request the original .docx before drawing authorship conclusions).');
  } else if (forensics.metadata?.fileType === 'pdf') {
    counterSignals.push('Uploaded file is a PDF (which omits Word editing time and revision history; request original .docx or Google Docs history before drawing authorship conclusions).');
  }

  // Overall 4-tier involvement level
  let involvementTier = 1;
  let involvementLabel = 'Minimal / None Detected';
  let likelyPattern = 'Consistent with independent student drafting';

  if (
    (draftingPts >= 4 && citationPts >= 3) ||
    signalWeight >= 8 ||
    (fabricatedCount > 0 && (lowEditTimeFlag || markdownFlag || academicCliches.length >= 4))
  ) {
    involvementTier = 4;
    involvementLabel = 'Extensive / Heavy AI Reliance Signals';
    likelyPattern = 'Multiple corroborating signals across drafting forensics, lexical clichés, and fabricated/mismatched citations';
  } else if (signalWeight >= 3.5 || fabricatedCount > 0 || mismatchCount > 0 || duplicateDoiCount > 0 || (draftingPts >= 2 && paraphrasingPts >= 2)) {
    involvementTier = 3;
    involvementLabel = 'Moderate / Hybrid AI or Paraphraser Signals';
    likelyPattern = 'Mixed signals consistent with hybrid AI-assisted summaries, paraphrasing, or block-stitching alongside human editing';
  } else if (signalWeight >= 1.5) {
    involvementTier = 2;
    involvementLabel = 'Light / Localized Assistance Signals';
    likelyPattern = 'Minor localized signals (e.g., isolated clichés or copy-paste formatting shifts); core paper appears largely student-driven';
  }

  const flaggedRoles = extentByRole.filter((r) => r.level === 'Elevated' || r.level === 'Moderate').map((r) => r.role.toLowerCase());
  const flaggedSections = sectionHeatmap.filter((s) => s.level === 'High' || s.level === 'Notable').map((s) => s.label);

  const narrativeSummary =
    involvementTier === 1
      ? 'No material forensic, citation-authenticity, or stylometric signals of AI generation were detected. The draft shows natural variation and clean formatting consistent with independent student work.'
      : involvementTier === 2
        ? `Only light, localized signals were detected${flaggedSections.length ? ` (primarily in ${flaggedSections.join(', ')})` : ''}. These indicators alone are not sufficient evidence of improper AI use; review alongside the student's writing history if needed.`
        : involvementTier === 3
          ? `Corroborating signals point to possible hybrid AI assistance or heavy paraphrasing${flaggedRoles.length ? ` concentrated in ${flaggedRoles.join(' and ')}` : ''}${flaggedSections.length ? ` (${flaggedSections.join(', ')})` : ''}. Because counter-signals may also exist, use the oral verification questions below and check document revision history before making an academic integrity determination.`
          : `Strong, converging signals across multiple layers${flaggedRoles.length ? ` (${flaggedRoles.join(', ')})` : ''} warrant immediate instructor review. Document metadata, source authenticity failures, and structural patterns together indicate substantial risk of unpermitted AI generation; verify with the student's original draft history and brief oral questioning.`;

  const aiExtentAssessment = {
    tier: involvementTier, // 1 | 2 | 3 | 4
    label: involvementLabel,
    likelyPattern,
    narrativeSummary,
    extentByRole,
    sectionHeatmap,
    counterSignals,
    disclaimer: 'Advisory evidence for human review only—no automated system can prove which specific AI tool (ChatGPT, Gemini, Perplexity, Claude, etc.) was used or replace instructor judgment.',
  };

  // Generate tailored baseline oral verification questions
  const citedRefs = layer2.references.slice(0, 3);
  const firstRefLabel = citedRefs[0] ? `${citedRefs[0].firstAuthorLast} (${citedRefs[0].year || 'n.d.'})` : 'your first primary research study';
  const secondRefLabel = citedRefs[1] ? `${citedRefs[1].firstAuthorLast} (${citedRefs[1].year || 'n.d.'})` : 'your second primary study';

  const defaultVerificationQuestions = [
    `In your own words, what specific experimental model and primary assay did ${firstRefLabel} use, and why did you select it for Theme 1?`,
    `How do the findings of ${firstRefLabel} and ${secondRefLabel} diverge or complement each other mechanistically?`,
    'Which methodological limitation in your Discussion section surprised you most when reading the primary articles, and how would your proposed follow-up experiment resolve it?',
    'Walk me through how you chose your three Scripture passages in the Faith & Science Integration section and how you connected their biblical context to the biological mechanism.',
  ];

  return {
    sentenceStats,
    sentenceCount: sentenceLengths.length,
    sentenceBins: bins,
    paraStats,
    paragraphCount: paraLengths.length,
    isLowBurstiness,
    isUniformParagraphs,
    clicheMatches,
    academicCliches,
    faithCliches,
    reviewPriority, // 'Low' | 'Moderate' | 'High'
    signals,
    aiExtentAssessment,
    defaultVerificationQuestions,
  };
}
