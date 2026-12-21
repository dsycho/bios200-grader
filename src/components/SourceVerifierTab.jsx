import React, { useState } from 'react';
import {
  SearchCheck,
  Loader2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  OctagonAlert,
  HelpCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import { VERIFICATION_STATUS } from '../utils/sourceVerifier.js';

const STATUS_STYLE = {
  [VERIFICATION_STATUS.VERIFIED]: {
    badge: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
    icon: CheckCircle2,
  },
  [VERIFICATION_STATUS.OUT_OF_DATE]: {
    badge: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    icon: Clock,
  },
  [VERIFICATION_STATUS.MISMATCH]: {
    badge: 'bg-[#FFEDD5] text-[#9A3412] border-[#FDBA74]',
    icon: AlertTriangle,
  },
  [VERIFICATION_STATUS.FABRICATED]: {
    badge: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
    icon: OctagonAlert,
  },
  [VERIFICATION_STATUS.UNVERIFIABLE]: {
    badge: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
    icon: HelpCircle,
  },
  [VERIFICATION_STATUS.PENDING]: {
    badge: 'bg-[#FAF9F6] text-[#707884] border-[#E3E0D7]',
    icon: HelpCircle,
  },
};

export default function SourceVerifierTab({
  student,
  config,
  verifyingProgress,
  onVerifyAll,
  onVerifySingle,
}) {
  const [expandedAbstracts, setExpandedAbstracts] = useState({});
  const refs = student.layer2.references;
  const verifications = student.verifications || {};
  const isRunning = Boolean(verifyingProgress);

  const counts = {
    verified: 0,
    outOfDate: 0,
    mismatch: 0,
    fabricated: 0,
    unverifiable: 0,
  };

  for (const r of refs) {
    const st = verifications[r.id]?.status;
    if (st === VERIFICATION_STATUS.VERIFIED) counts.verified += 1;
    else if (st === VERIFICATION_STATUS.OUT_OF_DATE) counts.outOfDate += 1;
    else if (st === VERIFICATION_STATUS.MISMATCH) counts.mismatch += 1;
    else if (st === VERIFICATION_STATUS.FABRICATED) counts.fabricated += 1;
    else if (st === VERIFICATION_STATUS.UNVERIFIABLE) counts.unverifiable += 1;
  }

  const toggleAbstract = (refId) => {
    setExpandedAbstracts((prev) => ({ ...prev, [refId]: !prev[refId] }));
  };

  return (
    <div className="space-y-4">
      {/* Verification Runner Header */}
      <div className="rounded-xl border border-[#E3E0D7] bg-[#FAF9F6] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Independent Source Verification (CrossRef + OpenAlex)
            </h3>
            <p className="text-[11px] text-[#707884]">
              Rate-limited (3 concurrent) • Checks existence, peer-review, {config.recencyYears}-yr window, metadata &amp; fetches abstracts.
            </p>
          </div>
          <button
            id="btn-verify-all-sources"
            type="button"
            disabled={isRunning || refs.length === 0}
            onClick={() => onVerifyAll(student.id)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1C1F24] hover:bg-[#313640] disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {verifyingProgress.completed}/{verifyingProgress.total}
              </>
            ) : (
              <>
                <SearchCheck className="w-3.5 h-3.5" />
                Verify All ({refs.length})
              </>
            )}
          </button>
        </div>

        {isRunning && (
          <div className="w-full h-1.5 rounded-full bg-[#E3E0D7] overflow-hidden">
            <div
              className="h-full bg-[#9B1C2E] transition-all duration-300"
              style={{
                width: `${Math.round((verifyingProgress.completed / Math.max(1, verifyingProgress.total)) * 100)}%`,
              }}
            />
          </div>
        )}

        {/* 5-Status Summary Strip */}
        <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
          <div className="rounded bg-[#DCFCE7] text-[#166534] py-1 px-1">
            <div className="font-bold font-mono-code text-xs">{counts.verified}</div>
            <div>Verified</div>
          </div>
          <div className="rounded bg-[#FEF3C7] text-[#92400E] py-1 px-1">
            <div className="font-bold font-mono-code text-xs">{counts.outOfDate}</div>
            <div>Out of Date</div>
          </div>
          <div className="rounded bg-[#FFEDD5] text-[#9A3412] py-1 px-1">
            <div className="font-bold font-mono-code text-xs">{counts.mismatch}</div>
            <div>Mismatch</div>
          </div>
          <div className="rounded bg-[#FEE2E2] text-[#991B1B] py-1 px-1">
            <div className="font-bold font-mono-code text-xs">{counts.fabricated}</div>
            <div>Fabricated</div>
          </div>
          <div className="rounded bg-[#F3F4F6] text-[#374151] py-1 px-1">
            <div className="font-bold font-mono-code text-xs">{counts.unverifiable}</div>
            <div>Unverif.</div>
          </div>
        </div>
      </div>

      {/* Reference Cards */}
      {refs.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#707884] rounded-xl border border-dashed border-[#D8D4C9] bg-white">
          No bibliography entries parsed yet. Use <strong>Adjust Bib Split</strong> in the paper viewer if the Bibliography section was not auto-detected.
        </div>
      ) : (
        <div className="space-y-2.5">
          {refs.map((ref) => {
            const v = verifications[ref.id];
            const status = v?.status || VERIFICATION_STATUS.PENDING;
            const style = STATUS_STYLE[status] || STATUS_STYLE[VERIFICATION_STATUS.PENDING];
            const Icon = style.icon;
            const citedCount = student.layer2.crossCheck.refUsageCounts[ref.id] || 0;
            const showAbs = Boolean(expandedAbstracts[ref.id]);

            return (
              <div
                key={ref.id}
                className="rounded-xl border border-[#E3E0D7] bg-white p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${style.badge}`}
                    >
                      <Icon className="w-3 h-3" />
                      {status}
                    </span>

                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F3F4F6] text-[#374151] capitalize">
                      {ref.declaredType === 'unspecified'
                        ? v?.inferredArticleKind
                          ? `Inferred: ${v.inferredArticleKind}`
                          : 'Type Unspecified'
                        : ref.declaredType}
                    </span>

                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono-code ${
                        citedCount === 0
                          ? 'bg-[#FEE2E2] text-[#991B1B] font-bold'
                          : 'bg-[#EFF6FF] text-[#1E40AF]'
                      }`}
                    >
                      {citedCount === 0 ? 'UNUSED (0 cites)' : `Cited ${citedCount}×`}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => onVerifySingle(student.id, ref)}
                    className="p-1 rounded hover:bg-[#EFECE4] text-[#707884] hover:text-[#1C1F24] cursor-pointer"
                    title="Re-verify this source"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-xs text-[#1C1F24] leading-relaxed">
                  {ref.raw}
                </div>

                {ref.doi && (
                  <div className="flex items-center gap-2 text-[11px] font-mono-code">
                    <a
                      href={`https://doi.org/${ref.doi}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                    >
                      https://doi.org/{ref.doi}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {v && (
                  <div className="pt-2 border-t border-[#EFECE4] space-y-1.5 text-[11px]">
                    <p className="text-[#4A515B] font-medium">{v.summary}</p>

                    {v.discrepancies?.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[#991B1B]">
                        {v.discrepancies.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    )}

                    {v.verifiedRecord && (
                      <div className="p-2 rounded-lg bg-[#FAF9F6] border border-[#E3E0D7] text-[11px] text-[#374151] space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#707884]">
                          Indexed Record ({v.verifiedRecord.sourceApi})
                        </div>
                        <div className="font-semibold text-[#1C1F24]">{v.verifiedRecord.title}</div>
                        <div>
                          {v.verifiedRecord.authors
                            .slice(0, 4)
                            .map((a) => a.family)
                            .join(', ')}
                          {v.verifiedRecord.authors.length > 4 ? ' et al.' : ''} ({v.verifiedRecord.year || 'n.d.'}) •{' '}
                          <em>{v.verifiedRecord.journal}</em>
                          {v.verifiedRecord.volume ? ` ${v.verifiedRecord.volume}` : ''}
                          {v.verifiedRecord.issue ? `(${v.verifiedRecord.issue})` : ''}
                          {v.verifiedRecord.pages ? `: ${v.verifiedRecord.pages}` : ''}
                        </div>
                      </div>
                    )}

                    {v.abstract && (
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleAbstract(ref.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          {showAbs ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Hide Fetched Abstract (used by Layer 4)
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              View Fetched Abstract ({v.abstract.split(/\s+/).length} words)
                            </>
                          )}
                        </button>
                        {showAbs && (
                          <p className="mt-1.5 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[11px] text-[#334155] leading-relaxed">
                            {v.abstract}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
