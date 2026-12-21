import React, { useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Download,
  AlertCircle,
  Loader2,
  RotateCcw,
  ExternalLink,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { TOTAL_RUBRIC_POINTS } from '../data/rubric.js';
import { computeEffectiveScores, buildComplianceRows } from '../utils/exporters.js';
import { ERROR_CATEGORIES } from '../utils/geminiGrader.js';
import { VERIFICATION_STATUS } from '../utils/sourceVerifier.js';

export default function GradingReportTab({
  student,
  config,
  isGradingGemini,
  geminiError,
  onRunGemini,
  onUpdatePointOverride,
  onResetOverrides,
  onExportMarkdown,
  onOpenSettings,
}) {
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [showEmptyCategories, setShowEmptyCategories] = useState(false);

  const { layer2, verifications, grading, pointOverrides } = student;
  const eff = computeEffectiveScores(grading, pointOverrides);
  const complianceRows = buildComplianceRows(student, config);
  const cutoffYear = new Date().getFullYear() - config.recencyYears;
  const hasOverrides = Object.keys(pointOverrides || {}).length > 0;

  const canvasFeedback = grading?.studentFeedback?.canvasParagraph || '';

  const handleCopyFeedback = async () => {
    try {
      await navigator.clipboard.writeText(canvasFeedback);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = canvasFeedback;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2000);
    }
  };

  const totalErrorCount = ERROR_CATEGORIES.reduce(
    (sum, c) => sum + (grading?.errorsByCategory?.[c.id]?.length || 0),
    0,
  );

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          id="btn-run-gemini-grade"
          type="button"
          disabled={isGradingGemini}
          onClick={() => {
            if (!config.geminiApiKey) {
              onOpenSettings();
            } else {
              onRunGemini(student.id);
            }
          }}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#9B1C2E] hover:bg-[#7A1322] disabled:opacity-60 text-white transition-colors cursor-pointer"
        >
          {isGradingGemini ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Grading with {config.geminiModel}…
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              {config.geminiApiKey ? `Run Full Rubric Grade (${config.geminiModel})` : 'Configure Key for Gemini Grade'}
            </>
          )}
        </button>

        <button
          id="btn-export-student-md"
          type="button"
          onClick={() => onExportMarkdown(student)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-[#F6F5F0] text-[#1C1F24] border border-[#D8D4C9] transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Report (.md)
        </button>
      </div>

      {geminiError && (
        <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{geminiError}</span>
        </div>
      )}

      {/* Score Banner */}
      <div className="rounded-xl border border-[#E3E0D7] bg-[#FAF9F6] p-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#707884]">
            BIOS 200 Grading Report • {grading?.source === 'gemini_full_grade' ? 'Gemini Full Grade' : 'Deterministic Baseline'}
          </div>
          <h2 className="text-base font-bold text-[#1C1F24] mt-0.5 truncate">{student.studentName}</h2>
          <div className="text-[11px] text-[#4A515B] truncate mt-0.5" title={student.paperTitle}>
            {student.paperTitle || 'Untitled Review Paper'}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div id="final-overall-score" className="text-2xl font-bold font-mono-code text-[#1C1F24] leading-none">
            {eff.totalScore}
            <span className="text-xs font-normal text-[#707884]">/{TOTAL_RUBRIC_POINTS}</span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1.5">
            <span className="text-xs font-mono-code text-[#4A515B]">{eff.percentage}%</span>
            <span
              className={`px-2 py-0.5 rounded text-xs font-bold ${
                eff.letterGrade === 'A'
                  ? 'bg-[#DCFCE7] text-[#166534]'
                  : eff.letterGrade === 'B'
                    ? 'bg-[#DBEAFE] text-[#1E40AF]'
                    : eff.letterGrade === 'C'
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#FEE2E2] text-[#991B1B]'
              }`}
            >
              {eff.letterGrade}
            </span>
          </div>
        </div>
      </div>

      {/* MASTER RUBRIC BREAKDOWN (TOP — Good & Missing Points per Category + Editable Overrides) */}
      <div id="master-rubric-breakdown" className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Master Rubric Breakdown ({TOTAL_RUBRIC_POINTS} pts)
            </h3>
            <p className="text-[10.5px] text-[#707884]">
              Strengths, point deductions, and editable instructor overrides by section
            </p>
          </div>
          {hasOverrides && (
            <button
              type="button"
              onClick={() => onResetOverrides(student.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[#9B1C2E] hover:bg-[#FEF2F2] transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>

        <div className="divide-y divide-[#EFECE4]">
          {eff.sections.map((sec, idx) => {
            const hasIssues = sec.missingPoints > 0 || (sec.deductionReasons?.length || 0) > 0;
            const overrideDelta = sec.isOverridden
              ? Math.round((sec.effectivePoints - sec.originalEarnedPoints) * 2) / 2
              : 0;

            return (
              <div key={sec.sectionId} className="p-3 space-y-2">
                {/* Section Header + Score Input */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#1C1F24]">
                        {idx + 1}. {sec.sectionTitle}
                      </span>
                      {sec.missingPoints === 0 ? (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#DCFCE7] text-[#166534]">
                          Full marks
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-code font-bold bg-[#FEE2E2] text-[#991B1B]">
                          -{sec.missingPoints} pt{sec.missingPoints === 1 ? '' : 's'}
                        </span>
                      )}
                      {sec.isOverridden && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#FEF3C7] text-[#92400E]">
                          Edited (auto: {sec.originalEarnedPoints})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      id={`override-${sec.sectionId}`}
                      type="number"
                      min={0}
                      max={sec.maxPoints}
                      step={0.5}
                      value={sec.effectivePoints}
                      onChange={(e) => onUpdatePointOverride(student.id, sec.sectionId, e.target.value)}
                      aria-label={`${sec.sectionTitle} earned points`}
                      className="w-16 text-right font-mono-code text-xs font-bold px-2 py-1 rounded border border-[#D8D4C9] focus:outline-none focus:border-[#9B1C2E] bg-white"
                    />
                    <span className="text-[11px] font-mono-code text-[#707884] w-8">
                      /{sec.maxPoints}
                    </span>
                  </div>
                </div>

                {/* Good (Strengths) */}
                {sec.strengths?.length > 0 && (
                  <div className="rounded-lg bg-[#F0FDF4]/70 border border-[#BBF7D0]/80 px-2.5 py-2 space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#166534]">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Good
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-[#14532D] leading-snug list-disc pl-4">
                      {sec.strengths.map((item, sIdx) => (
                        <li key={sIdx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Bad (Why Points Were Deducted) */}
                {hasIssues ? (
                  <div className="rounded-lg bg-[#FEF2F2]/75 border border-[#FECACA] px-2.5 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#991B1B]">
                        <XCircle className="w-3 h-3 shrink-0" />
                        Needs Work / Why Points Are Missing
                      </div>
                      {sec.wasCapped && (
                        <span className="text-[10px] font-medium text-[#991B1B]">
                          Capped at -{sec.maxPoints} max (raw -{sec.rawDeductedPoints})
                        </span>
                      )}
                    </div>

                    {sec.deductionReasons?.length > 0 ? (
                      <ul className="space-y-1 text-[11px] text-[#7F1D1D] leading-snug">
                        {sec.deductionReasons.map((reason, rIdx) => (
                          <li key={rIdx} className="flex items-start gap-1.5">
                            {reason.points ? (
                              <span className="shrink-0 mt-0.5 px-1 py-0.2 rounded bg-white border border-[#FECACA] font-mono-code text-[10px] font-bold text-[#B91C1C]">
                                -{reason.points}
                              </span>
                            ) : (
                              <span className="shrink-0 mt-1 w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
                            )}
                            <span>
                              <strong className="text-[#991B1B]">{reason.category}:</strong>{' '}
                              {reason.explanation}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-[#7F1D1D] leading-snug">
                        {sec.isOverridden
                          ? `Instructor adjusted score by ${overrideDelta > 0 ? `+${overrideDelta}` : overrideDelta} pt(s) from automatic score (${sec.originalEarnedPoints}/${sec.maxPoints}).`
                          : sec.rationale || `Missing ${sec.missingPoints} pt(s) per rubric evaluation.`}
                      </p>
                    )}

                    {sec.isOverridden && sec.deductionReasons?.length > 0 && (
                      <div className="text-[10.5px] text-[#92400E] pt-0.5">
                        Instructor override applied ({overrideDelta > 0 ? `+${overrideDelta}` : overrideDelta} pt(s) vs. automatic score of {sec.originalEarnedPoints}/{sec.maxPoints}).
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[10.5px] text-[#707884] px-0.5">
                    No points deducted in this section
                    {grading?.source !== 'gemini_full_grade'
                      ? ' (run Gemini Deep Grade for content & scientific accuracy review).'
                      : '.'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION A: Overall Assignment Compliance */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7]">
          <h3 className="text-xs font-bold text-[#1C1F24]">A. Overall Assignment Compliance</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-[#FAF9F6]/60 border-b border-[#EFECE4] text-[#707884]">
              <tr>
                <th className="text-left font-semibold px-3 py-1.5">Requirement</th>
                <th className="text-left font-semibold px-2 py-1.5">Result</th>
                <th className="text-right font-semibold px-3 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {complianceRows.map((row, idx) => {
                const isPass = row.status === 'Pass';
                const isWarn = /review|issues|out of date/i.test(row.status);
                return (
                  <tr key={idx}>
                    <td className="px-3 py-1.5 text-[#1C1F24]">{row.requirement}</td>
                    <td className="px-2 py-1.5 font-mono-code text-[#4A515B]">{row.result}</td>
                    <td className="px-3 py-1.5 text-right">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isPass
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : isWarn
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-[#FEE2E2] text-[#991B1B]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION B: Detailed Reference Verification Table */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1C1F24]">
            B. Detailed Reference Verification ({layer2.references.length})
          </h3>
          <span className="text-[10px] text-[#707884]">Only verified + cited count</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[10.5px]">
            <thead className="bg-[#FAF9F6]/60 border-b border-[#EFECE4] text-[#707884]">
              <tr>
                <th className="text-left font-semibold px-2.5 py-1.5">Reference</th>
                <th className="text-center font-semibold px-1.5 py-1.5">Exists</th>
                <th className="text-center font-semibold px-1.5 py-1.5">Type</th>
                <th className="text-center font-semibold px-1.5 py-1.5">≤10y</th>
                <th className="text-center font-semibold px-1.5 py-1.5">Cited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {layer2.references.map((ref) => {
                const v = verifications?.[ref.id];
                const cited = (layer2.crossCheck.refUsageCounts[ref.id] || 0) > 0;
                const yr = v?.verifiedRecord?.year || ref.year;
                const within10 = yr ? yr >= cutoffYear : false;
                const existsText = !v
                  ? 'Pending'
                  : v.status === VERIFICATION_STATUS.VERIFIED || v.status === VERIFICATION_STATUS.OUT_OF_DATE
                    ? 'Yes'
                    : v.status === VERIFICATION_STATUS.MISMATCH
                      ? 'Mismatch'
                      : v.status === VERIFICATION_STATUS.FABRICATED
                        ? 'No'
                        : 'Check';
                return (
                  <tr key={ref.id}>
                    <td className="px-2.5 py-1.5 text-[#1C1F24]">
                      <div className="font-semibold flex items-center gap-1">
                        <span>{ref.firstAuthorLast || ref.id} ({ref.year || 'n.d.'})</span>
                        {ref.doi && (
                          <a
                            href={`https://doi.org/${ref.doi}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#1D4ED8] hover:underline"
                            title={`https://doi.org/${ref.doi}`}
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                      {(ref.errors?.length > 0 || v?.discrepancies?.length > 0 || ref.duplicateDoiNote) && (
                        <div className="text-[10px] text-[#B91C1C] leading-snug mt-0.5">
                          {[
                            ...(ref.duplicateDoiNote ? [ref.duplicateDoiNote] : []),
                            ...(v?.discrepancies || []),
                            ...(ref.errors || []),
                          ]
                            .slice(0, 2)
                            .join(' • ')}
                        </div>
                      )}
                    </td>
                    <td className="px-1.5 py-1.5 text-center font-mono-code">
                      <span
                        className={
                          existsText === 'Yes'
                            ? 'text-[#15803D] font-bold'
                            : existsText === 'Pending' || existsText === 'Check'
                              ? 'text-[#707884]'
                              : 'text-[#B91C1C] font-bold'
                        }
                      >
                        {existsText}
                      </span>
                    </td>
                    <td className="px-1.5 py-1.5 text-center capitalize text-[#4A515B]">
                      {ref.declaredType !== 'unspecified'
                        ? ref.declaredType
                        : v?.inferredArticleKind || '—'}
                    </td>
                    <td className="px-1.5 py-1.5 text-center font-mono-code">
                      <span className={within10 ? 'text-[#15803D]' : 'text-[#B91C1C] font-bold'}>
                        {within10 ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-1.5 py-1.5 text-center font-mono-code">
                      <span className={cited ? 'text-[#15803D]' : 'text-[#B91C1C] font-bold'}>
                        {cited ? 'Yes' : 'No'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION C: Detailed Error List (11 Exact Categories) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1C1F24]">
            C. Detailed Error List ({totalErrorCount} item{totalErrorCount === 1 ? '' : 's'} across 11 categories)
          </h3>
          <button
            type="button"
            onClick={() => setShowEmptyCategories((v) => !v)}
            className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#707884] hover:text-[#1C1F24] cursor-pointer"
          >
            {showEmptyCategories ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            {showEmptyCategories ? 'Hide empty' : 'Show all 11'}
          </button>
        </div>

        <div className="divide-y divide-[#EFECE4]">
          {ERROR_CATEGORIES.map((cat) => {
            const rows = grading?.errorsByCategory?.[cat.id] || [];
            if (rows.length === 0 && !showEmptyCategories) return null;
            return (
              <div key={cat.id} className="p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold text-[#1C1F24]">
                    {cat.number}. {cat.title}
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code font-bold ${
                      rows.length === 0
                        ? 'bg-[#F0FDF4] text-[#15803D]'
                        : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {rows.length}
                  </span>
                </div>

                {rows.length === 0 ? (
                  <p className="text-[11px] text-[#15803D]">No errors identified in this category.</p>
                ) : (
                  <div className="space-y-1.5">
                    {rows.map((r, i) => (
                      <div
                        key={i}
                        className="p-2 rounded-lg bg-[#FAF9F6] border border-[#E7E4DC] text-[11px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#4A515B]">{r.location}</span>
                          {r.deduction > 0 && (
                            <span className="font-mono-code font-bold text-[#B91C1C]">
                              -{r.deduction} pt
                            </span>
                          )}
                        </div>
                        {r.original && (
                          <div className="font-mono-code text-[10.5px] text-[#7A1322] bg-white px-1.5 py-0.5 rounded border border-[#EFECE4] break-words">
                            {r.original}
                          </div>
                        )}
                        <div className="text-[#1C1F24] leading-snug">{r.explanation}</div>
                        {r.correction && (
                          <div className="text-[#166534] leading-snug">
                            <strong>Fix:</strong> {r.correction}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {totalErrorCount === 0 && !showEmptyCategories && (
            <div className="p-3.5 text-xs text-[#15803D]">
              No errors identified across all 11 categories.
            </div>
          )}
        </div>
      </div>

      {/* SECTION D: Final Point Deduction Summary (14 rows) + Editable Rubric Overrides */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7]">
          <h3 className="text-xs font-bold text-[#1C1F24]">D. Final Point Deduction Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-[#FAF9F6]/60 border-b border-[#EFECE4] text-[#707884]">
              <tr>
                <th className="text-left font-semibold px-3 py-1.5">Category</th>
                <th className="text-right font-semibold px-2 py-1.5">Deducted</th>
                <th className="text-left font-semibold px-3 py-1.5">Brief explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {(grading?.deductionSummary || []).map((row) => (
                <tr key={row.id} className={row.points > 0 ? 'bg-[#FEF2F2]/40' : ''}>
                  <td className="px-3 py-1.5 font-medium text-[#1C1F24]">{row.category}</td>
                  <td
                    className={`px-2 py-1.5 text-right font-mono-code font-bold ${
                      row.points > 0 ? 'text-[#B91C1C]' : 'text-[#707884]'
                    }`}
                  >
                    {row.points > 0 ? `-${row.points}` : '0'}
                  </td>
                  <td className="px-3 py-1.5 text-[#4A515B] leading-snug">{row.explanation}</td>
                </tr>
              ))}
              <tr className="bg-[#FAF9F6] font-bold">
                <td className="px-3 py-2 text-[#1C1F24]">Total deductions</td>
                <td className="px-2 py-2 text-right font-mono-code text-[#B91C1C]">
                  -{eff.totalDeductions}
                </td>
                <td className="px-3 py-2 text-[#4A515B]">Out of {TOTAL_RUBRIC_POINTS} pts</td>
              </tr>
              <tr className="bg-[#FAF9F6] font-bold">
                <td className="px-3 py-2 text-[#1C1F24]">Final score / percentage</td>
                <td className="px-2 py-2 text-right font-mono-code text-[#1C1F24]">
                  {eff.totalScore}/{TOTAL_RUBRIC_POINTS}
                </td>
                <td className="px-3 py-2 font-mono-code text-[#1C1F24]">
                  {eff.percentage}% ({eff.letterGrade})
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION E: Student-Facing Feedback (Canvas-Ready Paragraph) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1C1F24]">
            E. Student-Facing Feedback (Canvas-Ready)
          </h3>
          <button
            id="btn-copy-student-feedback"
            type="button"
            onClick={handleCopyFeedback}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white hover:bg-[#EFECE4] text-[#1C1F24] border border-[#D8D4C9] transition-colors cursor-pointer"
          >
            {copiedFeedback ? (
              <>
                <Check className="w-3 h-3 text-[#15803D]" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy Canvas Feedback
              </>
            )}
          </button>
        </div>

        <div className="p-3.5 text-xs text-[#2B3038] leading-relaxed">
          {canvasFeedback}
        </div>
      </div>
    </div>
  );
}
