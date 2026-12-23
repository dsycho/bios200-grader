import React from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  FileSearch,
  BarChart3,
  MessageSquareQuote,
  AlertTriangle,
  Sparkles,
  Scale,
  Layers,
  CheckCircle2,
  Info,
} from 'lucide-react';

const TIER_STEPS = [
  { tier: 1, short: 'Minimal / None', activeBg: 'bg-[#15803D]' },
  { tier: 2, short: 'Light / Editing', activeBg: 'bg-[#CA8A04]' },
  { tier: 3, short: 'Moderate / Hybrid', activeBg: 'bg-[#EA580C]' },
  { tier: 4, short: 'Extensive / Heavy', activeBg: 'bg-[#B91C1C]' },
];

const ROLE_BADGE = {
  None: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  Low: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  Moderate: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]',
  Elevated: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
};

const SECTION_BADGE = {
  Clean: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  Minor: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  Notable: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]',
  High: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
};

export default function ForensicsSignalsTab({ student }) {
  const { layer1, stylometry, grading } = student;
  const { forensics } = layer1;
  const meta = forensics.metadata || {};
  const priority = grading?.aiSignalsAndQuestions?.reviewPriority || stylometry.reviewPriority;
  const questions =
    grading?.aiSignalsAndQuestions?.verificationQuestions || stylometry.defaultVerificationQuestions;

  const localExtent = stylometry.aiExtentAssessment;
  const gemAi = grading?.aiSignalsAndQuestions || {};

  const effectiveTier = gemAi.involvementTier || localExtent.tier;
  const effectiveLabel = gemAi.involvementLabel || localExtent.label;
  const effectivePattern = gemAi.likelyUsagePattern || localExtent.likelyPattern;
  const effectiveNarrative = gemAi.extentNarrative || localExtent.narrativeSummary;
  const effectiveCounterSignals =
    gemAi.counterSignals && gemAi.counterSignals.length > 0
      ? gemAi.counterSignals
      : localExtent.counterSignals;

  const maxBinCount = Math.max(1, ...stylometry.sentenceBins.map((b) => b.count));

  const priorityTheme =
    priority === 'High'
      ? {
          bg: 'bg-[#FEF2F2] border-[#FECACA]',
          badge: 'bg-[#B91C1C] text-white',
          title: 'text-[#7F1D1D]',
          Icon: ShieldAlert,
        }
      : priority === 'Moderate'
        ? {
            bg: 'bg-[#FFFBEB] border-[#FDE68A]',
            badge: 'bg-[#B45309] text-white',
            title: 'text-[#78350F]',
            Icon: AlertTriangle,
          }
        : {
            bg: 'bg-[#F0FDF4] border-[#BBF7D0]',
            badge: 'bg-[#15803D] text-white',
            title: 'text-[#14532D]',
            Icon: ShieldCheck,
          };

  const PriorityIcon = priorityTheme.Icon;

  return (
    <div className="space-y-4">
      {meta.isTurnitinReport && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-xs text-[#1E3A8A] space-y-1">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              Turnitin Report — Context Over Raw % (0 pts Auto-Penalty)
            </span>
            {meta.turnitinSimilarityPct !== null && meta.turnitinSimilarityPct !== undefined && (
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#93C5FD] text-[10.5px] font-mono-code">
                Raw Index: {meta.turnitinSimilarityPct}% (info only)
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-[#1E40AF]">
            Turnitin cover/report pages were stripped automatically. Raw similarity % never triggers a deduction; copying is judged strictly by consecutive non-technical words (excluding bibliographies, permitted Scripture quotes, and technical/statistical terms): &lt;10 words = 0 pts, 10–14 words = -0.5, 15+ words = 0/2 Voice &amp; Originality (-1.5 to -2.0 in Body).
          </p>
        </div>
      )}

      {/* NEW: AI Involvement & Extent Assessment (Evidence-Based 4-Tier Breakdown — No Fake %) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 ${priorityTheme.bg}`}>
          <div className="flex items-center gap-2">
            <PriorityIcon className={`w-4 h-4 ${priorityTheme.title}`} />
            <div>
              <h3 className={`text-xs font-bold uppercase tracking-wider ${priorityTheme.title}`}>
                AI Involvement &amp; Extent Assessment
              </h3>
              <div className="text-[10px] text-[#4A515B]">
                {grading?.source === 'gemini_full_grade'
                  ? 'Local Forensics + Gemini Deep Semantic Audit'
                  : 'Local Forensics + Source Verification + Stylometry'}
              </div>
            </div>
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${priorityTheme.badge}`}>
            {priority} Review Priority
          </span>
        </div>

        <div className="p-3.5 space-y-3.5 text-xs">
          {/* 4-Step Visual Involvement Scale */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-bold text-[#1C1F24]">
                Level {effectiveTier} of 4 — {effectiveLabel}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {TIER_STEPS.map((st) => {
                const isReached = st.tier <= effectiveTier;
                const isCurrent = st.tier === effectiveTier;
                return (
                  <div key={st.tier} className="space-y-1">
                    <div
                      className={`h-2 rounded-full transition-colors ${
                        isReached ? TIER_STEPS[effectiveTier - 1].activeBg : 'bg-[#EFECE4]'
                      }`}
                    />
                    <div
                      className={`text-[9.5px] text-center leading-tight ${
                        isCurrent ? 'font-bold text-[#1C1F24]' : 'text-[#707884]'
                      }`}
                    >
                      {st.short}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Likely Pattern + Balanced Narrative */}
          <div className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E7E4DC] space-y-1.5">
            <div className="text-[11px]">
              <strong className="text-[#1C1F24]">Likely Pattern:</strong>{' '}
              <span className="text-[#374151]">{effectivePattern}</span>
            </div>
            <p className="text-[11px] text-[#4A515B] leading-relaxed">{effectiveNarrative}</p>
          </div>

          {/* Extent by Role (Where signals appear) */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1C1F24]">
              <Scale className="w-3.5 h-3.5 text-[#9B1C2E]" />
              Extent of Signals by Writing Stage
            </div>
            <div className="space-y-1.5">
              {localExtent.extentByRole.map((item) => (
                <div
                  key={item.id}
                  className="p-2 rounded-lg border border-[#EFECE4] bg-white flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#1C1F24]">{item.role}</div>
                    <div className="text-[10.5px] text-[#4A515B] leading-snug mt-0.5">
                      {item.evidence}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      ROLE_BADGE[item.level] || ROLE_BADGE.None
                    }`}
                  >
                    {item.level}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section-by-Section Signal Map */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1C1F24]">
              <Layers className="w-3.5 h-3.5 text-[#1D4ED8]" />
              Section-by-Section Signal Map
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {localExtent.sectionHeatmap.map((sec) => (
                <div
                  key={sec.sectionId}
                  className="p-2 rounded-lg border border-[#EFECE4] bg-[#FAF9F6]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-bold text-[#1C1F24] truncate">
                      {sec.label}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                        SECTION_BADGE[sec.level] || SECTION_BADGE.Clean
                      }`}
                    >
                      {sec.level}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#4A515B] mt-0.5 leading-snug">{sec.notes}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Counter-Signals Favoring Human Authorship */}
          {effectiveCounterSignals.length > 0 && (
            <div className="p-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#166534]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Counter-Signals Favoring Human Authorship (For Fairness)
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[10.5px] text-[#14532D]">
                {effectiveCounterSignals.map((cs, idx) => (
                  <li key={idx}>{cs}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Explicit Fair-Use Disclaimer */}
          <div className="flex items-start gap-1.5 text-[10px] text-[#707884] pt-1 border-t border-[#EFECE4]">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{localExtent.disclaimer}</span>
          </div>
        </div>
      </div>

      {/* File Metadata Forensics */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileSearch className="w-3.5 h-3.5 text-[#9B1C2E]" />
            <h3 className="text-xs font-bold text-[#1C1F24]">
              File Metadata Forensics (.{meta.fileType || student.fileType})
            </h3>
          </div>
          <span className="text-[10px] font-mono-code text-[#707884]">
            {meta.fileType === 'docx' ? 'docProps/app.xml + core.xml' : 'PDF Document Info'}
          </span>
        </div>

        <div className="p-3.5 space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {meta.fileType === 'docx' ? (
              <>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Edit Time (TotalTime)</div>
                  <div
                    className={`font-mono-code font-bold mt-0.5 ${
                      meta.totalTimeMinutes !== null && meta.totalTimeMinutes < 15
                        ? 'text-[#B91C1C]'
                        : 'text-[#1C1F24]'
                    }`}
                  >
                    {meta.totalTimeMinutes !== null && meta.totalTimeMinutes !== undefined
                      ? `${meta.totalTimeMinutes} min`
                      : 'Unavailable'}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Revision Count (cp:revision)</div>
                  <div
                    className={`font-mono-code font-bold mt-0.5 ${
                      meta.revision !== null && meta.revision <= 1 ? 'text-[#B45309]' : 'text-[#1C1F24]'
                    }`}
                  >
                    {meta.revision ?? 'Unavailable'}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Creator / Last Modified By</div>
                  <div className="font-mono-code font-medium text-[#1C1F24] mt-0.5 truncate">
                    {meta.creator || '—'} / {meta.lastModifiedBy || '—'}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Created → Modified</div>
                  <div className="font-mono-code text-[10px] text-[#1C1F24] mt-0.5 break-all">
                    {meta.created || '—'} → {meta.modified || '—'}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Creator / Producer</div>
                  <div className="font-mono-code text-[#1C1F24] mt-0.5 truncate">
                    {meta.creator || '—'} / {meta.producer || '—'}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
                  <div className="text-[#707884]">Author</div>
                  <div className="font-mono-code text-[#1C1F24] mt-0.5 truncate">
                    {meta.author || '—'}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4] col-span-2">
                  <div className="text-[#707884]">CreationDate → ModDate</div>
                  <div className="font-mono-code text-[10px] text-[#1C1F24] mt-0.5">
                    {meta.created || '—'} → {meta.modified || '—'}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Hidden Chars, Markdown & Typography */}
          <div className="pt-2 border-t border-[#EFECE4] grid grid-cols-3 gap-2 text-[11px]">
            <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
              <div className="text-[#707884]">Zero-Width Chars</div>
              <div
                className={`font-mono-code font-bold mt-0.5 ${
                  forensics.hiddenChars.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {forensics.hiddenChars.reduce((a, b) => a + b.count, 0)}
              </div>
            </div>
            <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
              <div className="text-[#707884]">Leftover Markdown</div>
              <div
                className={`font-mono-code font-bold mt-0.5 ${
                  forensics.markdownArtifacts.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {forensics.markdownArtifacts.length}
              </div>
            </div>
            <div className="p-2 rounded bg-[#FAF9F6] border border-[#EFECE4]">
              <div className="text-[#707884]">Em-Dashes / 1k w</div>
              <div className="font-mono-code font-bold text-[#1C1F24] mt-0.5">
                {forensics.typographyStats.emDashes} ({forensics.typographyStats.emDashPer1000})
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sentence-Length Variance (Burstiness) Chart */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Sentence-Length Variance (Burstiness)
            </h3>
          </div>
          <span
            className={`text-[10px] font-mono-code font-bold px-2 py-0.5 rounded ${
              stylometry.isLowBurstiness
                ? 'bg-[#FEF3C7] text-[#92400E]'
                : 'bg-[#DCFCE7] text-[#166534]'
            }`}
          >
            CV = {stylometry.sentenceStats.cv} • SD = {stylometry.sentenceStats.sd}w
          </span>
        </div>

        <div className="p-3.5 space-y-3">
          <div className="flex items-end gap-2 h-28 pt-2">
            {stylometry.sentenceBins.map((bin) => {
              const pct = Math.round((bin.count / maxBinCount) * 100);
              return (
                <div key={bin.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono-code text-[#4A515B]">{bin.count}</span>
                  <div className="w-full bg-[#EFECE4] rounded-t flex items-end h-18 overflow-hidden">
                    <div
                      className={`w-full rounded-t transition-all ${
                        stylometry.isLowBurstiness ? 'bg-[#D97706]' : 'bg-[#2563EB]'
                      }`}
                      style={{ height: `${Math.max(bin.count > 0 ? 8 : 0, pct)}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono-code text-[#707884]">{bin.label}</span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-[#EFECE4]">
            <div>
              <span className="text-[#707884]">Sentences analyzed:</span>{' '}
              <strong className="font-mono-code">{stylometry.sentenceCount}</strong> (mean {stylometry.sentenceStats.mean}w)
            </div>
            <div>
              <span className="text-[#707884]">Paragraph uniformity:</span>{' '}
              <strong className={`font-mono-code ${stylometry.isUniformParagraphs ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                CV {stylometry.paraStats.cv} ({stylometry.isUniformParagraphs ? 'Uniform' : 'Varied'})
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* AI Academic & Faith/Science Clichés */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
          <h3 className="text-xs font-bold text-[#1C1F24]">
            Cliché Scanner ({stylometry.academicCliches.length} Academic • {stylometry.faithCliches.length} Faith &amp; Science)
          </h3>
        </div>
        <div className="p-3.5 space-y-2 text-[11px]">
          {stylometry.clicheMatches.length === 0 ? (
            <p className="text-[#15803D]">No generic AI academic or Faith &amp; Science clichés detected.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[...new Set(stylometry.clicheMatches.map((c) => `${c.category}::${c.phrase.toLowerCase()}`))].map(
                (key) => {
                  const [cat, phrase] = key.split('::');
                  const count = stylometry.clicheMatches.filter(
                    (c) => c.category === cat && c.phrase.toLowerCase() === phrase,
                  ).length;
                  return (
                    <span
                      key={key}
                      className={`px-2 py-0.5 rounded-full font-medium border ${
                        cat === 'faith_science_cliche'
                          ? 'bg-[#FDF2F4] text-[#7A1322] border-[#F5C6CE]'
                          : 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]'
                      }`}
                    >
                      “{phrase}”{count > 1 ? ` ×${count}` : ''}
                    </span>
                  );
                },
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4 Oral Verification Questions */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center gap-1.5">
          <MessageSquareQuote className="w-3.5 h-3.5 text-[#9B1C2E]" />
          <h3 className="text-xs font-bold text-[#1C1F24]">
            Brief Oral Authorship Verification Questions (4)
          </h3>
        </div>
        <ol className="p-3.5 list-decimal pl-7 space-y-2 text-xs text-[#374151] leading-relaxed">
          {questions.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
