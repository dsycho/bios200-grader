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
  Info,
} from 'lucide-react';
import { TOTAL_RUBRIC_POINTS } from '../data/rubric.js';
import { computeEffectiveScores, buildComplianceRows } from '../utils/exporters.js';
import { ERROR_CATEGORIES } from '../utils/geminiGrader.js';
import { VERIFICATION_STATUS } from '../utils/sourceVerifier.js';
import { subCriterionLabel } from '../utils/subCriteria.js';

/** "Add a deduction" under one rubric row: row, points, and the note that goes into the report and Canvas comment. */
function RowDeductionForm({ section, onAdd }) {
  const rows = section.subCriteria || [];
  const [open, setOpen] = useState(false);
  const [criterionId, setCriterionId] = useState(rows[0]?.id || '');
  const [points, setPoints] = useState('0.5');
  const [note, setNote] = useState('');
  if (rows.length === 0) return null;
  if (!open) {
    return (
      <button
        type="button"
        id={`add-deduction-${section.sectionId}`}
        onClick={() => setOpen(true)}
        className="text-[10.5px] font-semibold text-[#9B1C2E] hover:underline cursor-pointer px-0.5"
      >
        + Add a deduction under a rubric row
      </button>
    );
  }
  const pts = Number(points);
  const valid = criterionId && pts > 0 && note.trim().length > 0;
  return (
    <form
      className="rounded-lg border border-[#E3E0D7] bg-white px-2.5 py-2 space-y-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onAdd({ criterionId, points: Math.round(pts * 2) / 2, note: note.trim() });
        setNote('');
        setOpen(false);
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="Rubric row"
          value={criterionId}
          onChange={(e) => setCriterionId(e.target.value)}
          className="text-[11px] px-1.5 py-1 rounded border border-[#D8D4C9] bg-white"
        >
          {rows.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.earnedPoints}/{c.maxPoints})
            </option>
          ))}
        </select>
        <span className="text-[11px] text-[#707884]">−</span>
        <input
          aria-label="Points to deduct"
          type="number"
          min={0.5}
          step={0.5}
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          className="w-14 text-right font-mono-code text-[11px] px-1.5 py-1 rounded border border-[#D8D4C9]"
        />
        <span className="text-[11px] text-[#707884]">pts</span>
      </div>
      <textarea
        aria-label="What the student should fix"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What to fix, as the student will read it (e.g. the result in paragraph 2 belongs to another study)"
        className="w-full text-[11px] px-1.5 py-1 rounded border border-[#D8D4C9]"
      />
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={!valid}
          className="px-2 py-1 rounded text-[11px] font-semibold bg-[#9B1C2E] text-white disabled:opacity-50 cursor-pointer"
        >
          Add deduction
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 py-1 rounded text-[11px] font-semibold border border-[#D8D4C9] cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function GradingReportTab({
  student,
  config,
  isGradingGemini,
  geminiError,
  onRunGemini,
  onUpdatePointOverride,
  onResetOverrides,
  onAddRowDeduction,
  onRemoveRowDeduction,
  verifyingProgress = null,
  onExportMarkdown,
  onOpenSettings,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [showEmptyCategories, setShowEmptyCategories] = useState(false);

  const { layer2, verifications, grading, pointOverrides, rowDeductions } = student;
  const eff = computeEffectiveScores(grading, pointOverrides, rowDeductions);
  const complianceRows = buildComplianceRows(student, config);
  const cutoffYear = new Date().getFullYear() - config.recencyYears;
  const hasOverrides = Object.keys(pointOverrides || {}).length > 0 || (rowDeductions?.length || 0) > 0;
  const yearMismatchRefIds = new Set((layer2.crossCheck.yearMismatchPairs || []).map((p) => p.reference.id));
  const authorTypoRefIds = new Set((layer2.crossCheck.authorTypoPairs || []).map((p) => p.reference.id));

  const canvasFeedback = grading?.studentFeedback?.canvasParagraph || '';
  const canvasAllSections = eff.canvasAllSections || grading?.studentFeedback?.canvasAllSections || canvasFeedback;

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const totalDeductionItemCount = ERROR_CATEGORIES.reduce(
    (sum, c) =>
      sum +
      (grading?.errorsByCategory?.[c.id] || []).filter((r) => (r.deduction || 0) > 0 || !r.isTip).length,
    0,
  );
  const totalTipItemCount = ERROR_CATEGORIES.reduce(
    (sum, c) => sum + (grading?.errorsByCategory?.[c.id] || []).filter((r) => r.isTip && !(r.deduction > 0)).length,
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

      {verifyingProgress && (
        <div id="verify-progress-note" className="p-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] text-[#1E3A8A] flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          Checking sources against CrossRef/OpenAlex… {verifyingProgress.completed}/{verifyingProgress.total}. The score
          updates when the check finishes.
        </div>
      )}

      {/* Score Banner */}
      <div className="rounded-xl border border-[#E3E0D7] bg-[#FAF9F6] p-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#707884]">
            BIOS 200 Locked Standard • {grading?.source === 'gemini_full_grade' ? 'Gemini Full Grade' : 'Deterministic Baseline'}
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

      {/* SECTION SUMMARY TABLE (Possible, Earned, Deducted, Concise Rationale) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1C1F24]">Section Summary Table ({TOTAL_RUBRIC_POINTS} pts)</h3>
          <span className="text-[10px] text-[#707884]">Clear, evident errors only</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[10.5px]">
            <thead className="bg-[#FAF9F6]/60 border-b border-[#EFECE4] text-[#707884]">
              <tr>
                <th className="text-left font-semibold px-2.5 py-1.5">Section</th>
                <th className="text-right font-semibold px-1.5 py-1.5">Possible</th>
                <th className="text-right font-semibold px-1.5 py-1.5">Earned</th>
                <th className="text-right font-semibold px-2.5 py-1.5">Deducted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {eff.sections.map((sec, idx) => (
                <tr key={sec.sectionId}>
                  <td className="px-2.5 py-1.5 font-medium text-[#1C1F24]">
                    {idx + 1}. {sec.sectionTitle}
                  </td>
                  <td className="px-1.5 py-1.5 text-right font-mono-code text-[#4A515B]">{sec.maxPoints}</td>
                  <td className="px-1.5 py-1.5 text-right font-mono-code font-bold text-[#1C1F24]">
                    {sec.effectivePoints}
                  </td>
                  <td
                    className={`px-2.5 py-1.5 text-right font-mono-code font-bold ${
                      sec.missingPoints > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {sec.missingPoints > 0 ? `-${sec.missingPoints}` : '0'}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#FAF9F6] font-bold">
                <td className="px-2.5 py-1.5 text-[#1C1F24]">Total</td>
                <td className="px-1.5 py-1.5 text-right font-mono-code text-[#4A515B]">{TOTAL_RUBRIC_POINTS}</td>
                <td className="px-1.5 py-1.5 text-right font-mono-code text-[#1C1F24]">{eff.totalScore}</td>
                <td className="px-2.5 py-1.5 text-right font-mono-code text-[#B91C1C]">
                  {eff.totalDeductions > 0 ? `-${eff.totalDeductions}` : '0'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* MASTER RUBRIC BREAKDOWN (Good, Point Deductions, No-Penalty Coaching Tips + Editable Overrides) */}
      <div id="master-rubric-breakdown" className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Master Rubric Breakdown ({TOTAL_RUBRIC_POINTS} pts)
            </h3>
            <p className="text-[10.5px] text-[#707884]">
              Strengths, point deductions, no-penalty tips, and editable overrides by section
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
            const hasTips = (sec.coachingTips?.length || 0) > 0;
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

                {/* Point Deductions */}
                {hasIssues ? (
                  <div className="rounded-lg bg-[#FEF2F2]/75 border border-[#FECACA] px-2.5 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#991B1B]">
                        <XCircle className="w-3 h-3 shrink-0" />
                        Point Deductions
                      </div>
                      {sec.wasCapped && (
                        <span className="text-[10px] font-medium text-[#991B1B]">
                          Rubric caps applied (raw -{sec.rawDeductedPoints})
                        </span>
                      )}
                    </div>

                    {sec.deductionReasons?.length > 0 ? (
                      <ul className="space-y-1 text-[11px] text-[#7F1D1D] leading-snug">
                        {(sec.subCriteria?.some((c) => c.deducted > 0) && !sec.isOverridden
                          ? sec.subCriteria
                              .filter((c) => c.deducted > 0)
                              .flatMap((c) => [{ header: subCriterionLabel(c) }, ...c.reasons])
                          : sec.deductionReasons
                        ).map((reason, rIdx) =>
                          reason.header ? (
                            <li key={rIdx} className="pt-0.5 text-[10.5px] font-bold text-[#991B1B]">
                              {reason.header}
                            </li>
                          ) : (
                          <li key={rIdx} className="flex items-start gap-1.5">
                            {reason.points ? (
                              <span className="shrink-0 mt-0.5 px-1 py-0.2 rounded bg-white border border-[#FECACA] font-mono-code text-[10px] font-bold text-[#B91C1C]">
                                -{reason.points}
                              </span>
                            ) : (
                              <span className="shrink-0 mt-1 w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
                            )}
                            <span className="flex-1">
                              <strong className="text-[#991B1B]">{reason.category}:</strong>{' '}
                              {reason.explanation}
                            </span>
                            {reason.instructorDeductionId && onRemoveRowDeduction && (
                              <button
                                type="button"
                                onClick={() => onRemoveRowDeduction(student.id, reason.instructorDeductionId)}
                                className="shrink-0 text-[10px] font-semibold text-[#991B1B] underline hover:no-underline cursor-pointer"
                                aria-label="Remove this deduction"
                              >
                                Remove
                              </button>
                            )}
                          </li>
                          ),
                        )}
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

                {/* The instructor's own deduction under one rubric row (content the automatic checks can't judge) */}
                {onAddRowDeduction && !sec.isOverridden && (
                  <RowDeductionForm
                    section={sec}
                    onAdd={(d) => onAddRowDeduction(student.id, { ...d, sectionId: sec.sectionId })}
                  />
                )}

                {/* No-Penalty Coaching Tips (0 pts) */}
                {hasTips && (
                  <div className="rounded-lg bg-[#EFF6FF]/75 border border-[#BFDBFE] px-2.5 py-2 space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#1E40AF]">
                      <Info className="w-3 h-3 shrink-0" />
                      No-Penalty Coaching Tips (0 pts)
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-[#1E3A8A] leading-snug list-disc pl-4">
                      {sec.coachingTips.map((tip, tIdx) => (
                        <li key={tIdx}>{tip}</li>
                      ))}
                    </ul>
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
                const isTip = /tip/i.test(row.status);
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
                            : isTip
                              ? 'bg-[#DBEAFE] text-[#1E40AF]'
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
                const exactCited = (layer2.crossCheck.refUsageCounts[ref.id] || 0) > 0;
                const citedViaYear = !exactCited && yearMismatchRefIds.has(ref.id);
                const citedViaTypo = !exactCited && authorTypoRefIds.has(ref.id);
                const yr = v?.verifiedRecord?.year || ref.year;
                const within10 = yr ? yr >= cutoffYear : false;
                const isBorderline = !within10 && Boolean(v?.isBorderlineRecency || (yr && yr === cutoffYear - 1));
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
                      <span
                        className={
                          within10
                            ? 'text-[#15803D]'
                            : isBorderline
                              ? 'text-[#1E40AF] font-semibold'
                              : 'text-[#B91C1C] font-bold'
                        }
                        title={isBorderline ? 'Borderline ~10-year source (0 pts tip, still counted)' : undefined}
                      >
                        {within10 ? 'Yes' : isBorderline ? 'Tip' : 'No'}
                      </span>
                    </td>
                    <td className="px-1.5 py-1.5 text-center font-mono-code">
                      <span
                        className={
                          exactCited
                            ? 'text-[#15803D]'
                            : citedViaYear || citedViaTypo
                              ? 'text-[#B45309] font-semibold'
                              : 'text-[#B91C1C] font-bold'
                        }
                        title={
                          citedViaYear
                            ? 'Cited with mismatched year (reconciled; still counted)'
                            : citedViaTypo
                              ? 'Cited with misspelled surname (reconciled; still counted)'
                              : undefined
                        }
                      >
                        {exactCited ? 'Yes' : citedViaYear ? 'Yr*' : citedViaTypo ? 'Typo*' : 'No'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION C: Detailed Error List (11 Exact Categories — Point Deductions vs. Tips) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1C1F24]">
            C. Detailed Error &amp; Tip List ({totalDeductionItemCount} error{totalDeductionItemCount === 1 ? '' : 's'}
            {totalTipItemCount > 0 ? `, ${totalTipItemCount} tip${totalTipItemCount === 1 ? '' : 's'}` : ''})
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
            const activeCount = rows.filter((r) => (r.deduction || 0) > 0 || !r.isTip).length;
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
                        : activeCount === 0
                          ? 'bg-[#DBEAFE] text-[#1E40AF]'
                          : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {activeCount === 0 && rows.length > 0 ? `${rows.length} tip` : rows.length}
                  </span>
                </div>

                {rows.length === 0 ? (
                  <p className="text-[11px] text-[#15803D]">No errors identified in this category.</p>
                ) : (
                  <div className="space-y-1.5">
                    {rows.map((r, i) => {
                      const isTipOnly = Boolean(r.isTip && !(r.deduction > 0));
                      return (
                        <div
                          key={i}
                          className={`p-2 rounded-lg border text-[11px] space-y-0.5 ${
                            isTipOnly
                              ? 'bg-[#EFF6FF]/60 border-[#BFDBFE]'
                              : 'bg-[#FAF9F6] border-[#E7E4DC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#4A515B]">{r.location}</span>
                            {r.deduction > 0 ? (
                              <span className="font-mono-code font-bold text-[#B91C1C]">
                                -{r.deduction} pt
                              </span>
                            ) : isTipOnly ? (
                              <span className="px-1.5 py-0.2 rounded bg-white border border-[#BFDBFE] font-mono-code text-[10px] font-semibold text-[#1E40AF]">
                                Tip (0 pts)
                              </span>
                            ) : null}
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
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {totalDeductionItemCount === 0 && totalTipItemCount === 0 && !showEmptyCategories && (
            <div className="p-3.5 text-xs text-[#15803D]">
              No errors identified across all 11 categories.
            </div>
          )}
        </div>
      </div>

      {/* SECTION D: Final Point Deduction Summary */}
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

      {/* SECTION E: Ready-to-Paste Canvas Feedback Per Section (Deductions vs. No-Penalty Coaching Tips) */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#1C1F24]">
              E. Ready-to-Paste Canvas Feedback (By Section)
            </h3>
            <p className="text-[10px] text-[#707884]">
              Separates point deductions from 0-pt coaching tips for each rubric section
            </p>
          </div>
          <button
            id="btn-copy-all-canvas-sections"
            type="button"
            onClick={() => copyText(canvasAllSections, 'all_sections')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#9B1C2E] hover:bg-[#7A1322] text-white transition-colors cursor-pointer shrink-0"
          >
            {copiedKey === 'all_sections' ? (
              <>
                <Check className="w-3 h-3" />
                Copied All!
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy All Sections
              </>
            )}
          </button>
        </div>

        <div className="divide-y divide-[#EFECE4]">
          {eff.sections.map((sec) => (
            <div key={sec.sectionId} className="p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#1C1F24]">
                  {sec.sectionTitle} ({sec.effectivePoints} / {sec.maxPoints})
                </span>
                <button
                  type="button"
                  onClick={() => copyText(sec.canvasFeedback, `sec-${sec.sectionId}`)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold bg-white hover:bg-[#EFECE4] text-[#1C1F24] border border-[#D8D4C9] transition-colors cursor-pointer"
                >
                  {copiedKey === `sec-${sec.sectionId}` ? (
                    <>
                      <Check className="w-3 h-3 text-[#15803D]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[11px] text-[#2B3038] bg-[#FAF9F6] border border-[#E7E4DC] rounded-lg p-2.5 leading-relaxed">
                {sec.canvasFeedback}
              </pre>
            </div>
          ))}

          {/* Overall Summary Paragraph */}
          <div className="p-3 space-y-1.5 bg-[#FAF9F6]/50">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#1C1F24]">Overall Summary Paragraph</span>
              <button
                id="btn-copy-student-feedback"
                type="button"
                onClick={() => copyText(canvasFeedback, 'summary')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold bg-white hover:bg-[#EFECE4] text-[#1C1F24] border border-[#D8D4C9] transition-colors cursor-pointer"
              >
                {copiedKey === 'summary' ? (
                  <>
                    <Check className="w-3 h-3 text-[#15803D]" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy Summary
                  </>
                )}
              </button>
            </div>
            <div className="text-xs text-[#2B3038] leading-relaxed">{canvasFeedback}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
