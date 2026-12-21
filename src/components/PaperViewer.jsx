import React, { useMemo, useState } from 'react';
import {
  Scissors,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Quote,
  BookMarked,
  AlertTriangle,
  Sparkles,
  Eye,
} from 'lucide-react';

function renderAnnotatedText(text, spans) {
  if (!spans || spans.length === 0) return text;

  // Sort by start offset, preferring higher-priority / longer spans on overlap
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.priority - a.priority || (b.end - b.start) - (a.end - a.start));
  const merged = [];
  let cursor = 0;

  for (const sp of sorted) {
    if (sp.start < cursor || sp.end <= sp.start) continue;
    merged.push(sp);
    cursor = sp.end;
  }

  const nodes = [];
  let pos = 0;
  merged.forEach((sp, idx) => {
    if (sp.start > pos) {
      nodes.push(<React.Fragment key={`t-${idx}`}>{text.slice(pos, sp.start)}</React.Fragment>);
    }
    const content = sp.replacementLabel || text.slice(sp.start, sp.end);
    nodes.push(
      <mark key={`m-${idx}`} className={sp.className} title={sp.tooltip}>
        {content}
      </mark>,
    );
    pos = sp.end;
  });

  if (pos < text.length) {
    nodes.push(<React.Fragment key="t-end">{text.slice(pos)}</React.Fragment>);
  }
  return nodes;
}

export default function PaperViewer({
  student,
  config,
  onSetManualSplit,
}) {
  const [splitMode, setSplitMode] = useState(false);
  const [highlights, setHighlights] = useState({
    quotes: true,
    citations: true,
    integrity: true,
    cliches: true,
    artifacts: true,
  });

  const toggleHighlight = (key) => {
    setHighlights((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const { layer1, layer2, stylometry, grading } = student;
  const { paragraphs, split, sectionCheck, quotes } = layer1;

  // Build paragraph-indexed highlight spans
  const spansByParagraph = useMemo(() => {
    const map = {};
    const addSpan = (pIdx, span) => {
      if (!map[pIdx]) map[pIdx] = [];
      map[pIdx].push(span);
    };

    if (highlights.quotes) {
      for (const q of quotes.scientificQuotes) {
        addSpan(q.paragraphIndex, {
          start: q.startOffset,
          end: q.endOffset,
          priority: 5,
          className: 'hl-quote-sci',
          tooltip: `Scientific Direct Quote (Academic Integrity Deduction)${q.associatedSource ? ` — near ${q.associatedSource}` : ''}`,
        });
      }
      for (const q of quotes.permittedBiblicalQuotes) {
        addSpan(q.paragraphIndex, {
          start: q.startOffset,
          end: q.endOffset,
          priority: 5,
          className: 'hl-quote-bible',
          tooltip: 'Permitted Biblical Quotation (Faith & Science Integration — No Penalty)',
        });
      }
    }

    if (highlights.citations) {
      const orphanIds = new Set(layer2.crossCheck.orphanCitations.map((c) => c.id));
      // Deduplicate parenthetical ranges per paragraph
      const seenParen = new Set();
      for (const cit of layer2.citations) {
        const key = `${cit.paragraphIndex}:${cit.startOffset}:${cit.endOffset}`;
        if (seenParen.has(key)) continue;
        seenParen.add(key);

        const groupCits = layer2.citations.filter(
          (c) =>
            c.paragraphIndex === cit.paragraphIndex &&
            c.startOffset === cit.startOffset &&
            c.endOffset === cit.endOffset,
        );
        const allErrs = groupCits.flatMap((c) => c.errors);
        const hasOrphan = groupCits.some((c) => orphanIds.has(c.id));
        const hasIssue = allErrs.length > 0 || hasOrphan;

        addSpan(cit.paragraphIndex, {
          start: cit.startOffset,
          end: cit.endOffset,
          priority: 4,
          className: hasIssue ? 'hl-citation-err' : 'hl-citation-ok',
          tooltip: hasIssue
            ? [
                hasOrphan ? 'Orphan citation: missing from Bibliography.' : '',
                ...allErrs,
              ]
                .filter(Boolean)
                .join(' ')
            : 'Valid Biola Pechenik citation matched in Bibliography',
        });
      }
    }

    if (highlights.integrity && grading) {
      const flaggedPassages = [
        ...(grading.academicIntegrityFindings || [])
          .filter((f) => f.type !== 'Scientific Direct Quote' && f.passage)
          .map((f) => ({ text: f.passage, tip: `Integrity (${f.source}): ${f.explanation}` })),
        ...(grading.scientificAccuracyFindings || [])
          .filter((f) => f.claimPassage)
          .map((f) => ({ text: f.claimPassage, tip: `Scientific Accuracy (${f.citedSource}): ${f.explanation}` })),
      ];

      for (const fp of flaggedPassages) {
        const needle = fp.text.replace(/^["“]|["”]$/g, '').trim();
        if (needle.length < 10) continue;
        for (const para of split.manuscriptParagraphs) {
          const pos = para.text.toLowerCase().indexOf(needle.toLowerCase().slice(0, 60));
          if (pos !== -1) {
            addSpan(para.index, {
              start: pos,
              end: Math.min(para.text.length, pos + needle.length),
              priority: 4,
              className: 'hl-integrity',
              tooltip: fp.tip,
            });
            break;
          }
        }
      }
    }

    if (highlights.cliches) {
      for (const cl of stylometry.clicheMatches) {
        addSpan(cl.paragraphIndex, {
          start: cl.startOffset,
          end: cl.endOffset,
          priority: 2,
          className: 'hl-cliche',
          tooltip:
            cl.category === 'faith_science_cliche'
              ? `Generic Faith & Science cliché: "${cl.phrase}"`
              : `AI-associated academic cliché: "${cl.phrase}"`,
        });
      }
    }

    if (highlights.artifacts) {
      for (const para of paragraphs) {
        // Invisible zero-width characters
        const zwRe = /[\u200B\u200C\u200D\uFEFF\u2060]/g;
        let m;
        while ((m = zwRe.exec(para.text)) !== null) {
          addSpan(para.index, {
            start: m.index,
            end: m.index + 1,
            priority: 6,
            className: 'hl-artifact',
            replacementLabel: `[U+${m[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`,
            tooltip: 'Hidden zero-width character (copy-paste artifact)',
          });
        }

        // Leftover markdown tokens
        const mdRe = /(\*\*[^*\n]{2,80}\*\*|^#{2,4}\s+)/g;
        while ((m = mdRe.exec(para.text)) !== null) {
          addSpan(para.index, {
            start: m.index,
            end: m.index + m[0].length,
            priority: 3,
            className: 'hl-artifact',
            tooltip: 'Leftover Markdown formatting artifact',
          });
        }
      }
    }

    return map;
  }, [highlights, quotes, layer2, stylometry, grading, paragraphs, split.manuscriptParagraphs]);

  const wc = split.manuscriptWordCount;
  const wcOk = wc >= config.minWords;

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full bg-[#F6F5F0] overflow-hidden">
      {/* Top Compliance & Highlight Toolbar */}
      <div className="shrink-0 bg-white border-b border-[#E3E0D7] px-4 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-sm font-bold text-[#1C1F24]">{student.studentName}</span>
            <span
              id="badge-word-count"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono-code font-semibold ${
                wcOk
                  ? 'bg-[#DCFCE7] text-[#166534]'
                  : 'bg-[#FEE2E2] text-[#991B1B]'
              }`}
            >
              {wc.toLocaleString()} / {config.minWords.toLocaleString()} words (excl. bib)
            </span>
            <span className="text-[11px] text-[#707884] font-mono-code">
              +{split.bibliographyWordCount}w bib
            </span>
            {student.metadata?.textSource === 'ocr' && (
              <span
                id="badge-read-from-images"
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]"
                title="This PDF's pages are pictures, so the text was read with OCR. Spelling, punctuation and quote-mark findings may come from misread characters: check them against the page. Italics and Word file details are not available."
              >
                {student.metadata?.isTurnitinReport ? 'Turnitin report · read from page images' : 'Read from page images'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {split.isManualOverride && (
              <button
                id="btn-reset-bib-split"
                type="button"
                onClick={() => {
                  onSetManualSplit(student.id, null);
                  setSplitMode(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-[#7A1322] bg-[#FDF2F4] hover:bg-[#FCE7EB] border border-[#F5C6CE] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Auto Split
              </button>
            )}
            <button
              id="btn-toggle-bib-split"
              type="button"
              onClick={() => setSplitMode((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                splitMode
                  ? 'bg-[#9B1C2E] text-white border-[#9B1C2E]'
                  : 'bg-[#FAF9F6] text-[#4A515B] border-[#E3E0D7] hover:bg-[#EFECE4]'
              }`}
            >
              <Scissors className="w-3 h-3" />
              {splitMode ? 'Click Paragraph to Split Bib' : 'Adjust Bib Split'}
            </button>
          </div>
        </div>

        {/* 6 Required Sections Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {sectionCheck.sections.map((sec) => (
            <span
              key={sec.id}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${
                sec.present
                  ? 'bg-[#F8FAF8] text-[#166534] border-[#CBE9D2]'
                  : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
              }`}
            >
              {sec.present ? (
                <CheckCircle2 className="w-2.5 h-2.5" />
              ) : (
                <XCircle className="w-2.5 h-2.5" />
              )}
              {sec.label}
            </span>
          ))}
        </div>

        {/* Toggleable Highlight Layer Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#707884] mr-1">
            <Eye className="w-3 h-3" />
            Highlights:
          </span>

          <button
            type="button"
            onClick={() => toggleHighlight('quotes')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              highlights.quotes
                ? 'bg-[#FEE2E2] text-[#7F1D1D] border-[#FCA5A5]'
                : 'bg-white text-[#707884] border-[#E3E0D7]'
            }`}
          >
            <Quote className="w-3 h-3" />
            Direct Quotes ({quotes.scientificQuotes.length} sci / {quotes.permittedBiblicalQuotes.length} Bible)
          </button>

          <button
            type="button"
            onClick={() => toggleHighlight('citations')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              highlights.citations
                ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                : 'bg-white text-[#707884] border-[#E3E0D7]'
            }`}
          >
            <BookMarked className="w-3 h-3" />
            In-Text Citations ({layer2.citations.length})
          </button>

          <button
            type="button"
            onClick={() => toggleHighlight('integrity')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              highlights.integrity
                ? 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]'
                : 'bg-white text-[#707884] border-[#E3E0D7]'
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            Integrity / Accuracy
          </button>

          <button
            type="button"
            onClick={() => toggleHighlight('cliches')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              highlights.cliches
                ? 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]'
                : 'bg-white text-[#707884] border-[#E3E0D7]'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            AI / Faith Clichés ({stylometry.clicheMatches.length})
          </button>

          <button
            type="button"
            onClick={() => toggleHighlight('artifacts')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              highlights.artifacts
                ? 'bg-[#FCE7F3] text-[#9D174D] border-[#F9A8D4]'
                : 'bg-white text-[#707884] border-[#E3E0D7]'
            }`}
          >
            Hidden Chars / MD ({layer1.forensics.hiddenChars.reduce((a, b) => a + b.count, 0) + layer1.forensics.markdownArtifacts.length})
          </button>
        </div>
      </div>

      {/* Scrollable Manuscript Paper Surface */}
      <div className="flex-1 overflow-y-auto workbench-scroll p-5 lg:p-7">
        <article className="max-w-3xl mx-auto bg-[#FFFEFB] border border-[#E3E0D7] rounded-xl shadow-xs px-7 py-8 sm:px-10 sm:py-10">
          {splitMode && (
            <div className="mb-5 p-3 rounded-lg bg-[#FDF2F4] border border-[#F5C6CE] text-xs text-[#7A1322] flex items-center justify-between">
              <span>
                <strong>Manual Bibliography Split Mode:</strong> Click any paragraph below to mark where the Bibliography / Literature Cited begins. Everything above it counts toward the manuscript word count.
              </span>
              <button
                type="button"
                onClick={() => setSplitMode(false)}
                className="ml-3 px-2 py-0.5 rounded bg-white border border-[#E5B4BD] font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          <div className="space-y-4 font-manuscript text-[15.5px] leading-[1.78] text-[#1F242D]">
            {paragraphs.map((para) => {
              const isBibStart = split.hasBibliography && para.index === split.effectiveSplitIndex;
              const isBib = split.hasBibliography && para.index >= split.effectiveSplitIndex;
              const isHeading =
                para.text.length <= 115 &&
                !para.text.endsWith('.') &&
                /^(?:\d+\.?\s*|#{1,4}\s*)?(?:abstract|introduction|theme\s*[12]|body|discussion|conclusion|faith\s*(?:&|and)\s*science|bibliography|literature\s+cited|references|primary\s+research|review\s+articles)/i.test(
                  para.text.trim(),
                );

              const spans = spansByParagraph[para.index] || [];

              return (
                <React.Fragment key={para.index}>
                  {isBibStart && (
                    <div
                      id="bib-split-divider"
                      className="my-6 flex items-center gap-3 font-sans"
                    >
                      <div className="h-px flex-1 bg-[#9B1C2E]/30" />
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FDF2F4] text-[#9B1C2E] border border-[#F5C6CE]">
                        Bibliography Split {split.isManualOverride ? '(Manual Override)' : '(Auto-Detected)'} — Excluded From Word Count
                      </span>
                      <div className="h-px flex-1 bg-[#9B1C2E]/30" />
                    </div>
                  )}

                  <div
                    onClick={() => {
                      if (splitMode) {
                        onSetManualSplit(student.id, para.index);
                        setSplitMode(false);
                      }
                    }}
                    className={`relative rounded transition-colors ${
                      splitMode
                        ? 'cursor-pointer hover:bg-[#FDF2F4] hover:ring-1 hover:ring-[#9B1C2E]/40 px-2 py-1 -mx-2'
                        : ''
                    } ${
                      isHeading
                        ? 'font-sans font-bold text-[#1C1F24] text-[14.5px] tracking-tight pt-2'
                        : ''
                    } ${
                      isBib && !isHeading
                        ? 'text-[13.5px] leading-[1.6] text-[#374151] pl-7 -indent-7'
                        : ''
                    }`}
                  >
                    {renderAnnotatedText(para.text, spans)}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </article>
      </div>
    </section>
  );
}
