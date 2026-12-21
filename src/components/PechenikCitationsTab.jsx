import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Link2Off,
  FileWarning,
  Dna,
  BookOpen,
} from 'lucide-react';

export default function PechenikCitationsTab({ student }) {
  const { layer2 } = student;
  const {
    citations,
    inTextErrors,
    references,
    referenceListErrors,
    hasExplicitTypeDistinction,
    bioNamingErrors,
    crossCheck,
  } = layer2;

  return (
    <div className="space-y-4">
      {/* Summary Metrics */}
      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div className="text-sm font-bold font-mono-code text-[#1C1F24]">{citations.length}</div>
          <div className="text-[10px] text-[#707884]">In-Text Cites</div>
        </div>
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div
            className={`text-sm font-bold font-mono-code ${
              inTextErrors.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {inTextErrors.length}
          </div>
          <div className="text-[10px] text-[#707884]">In-Text Errs</div>
        </div>
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div
            className={`text-sm font-bold font-mono-code ${
              referenceListErrors.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {referenceListErrors.length}
          </div>
          <div className="text-[10px] text-[#707884]">Ref List Errs</div>
        </div>
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div
            className={`text-sm font-bold font-mono-code ${
              crossCheck.unusedReferences.length + crossCheck.orphanCitations.length > 0
                ? 'text-[#B91C1C]'
                : 'text-[#15803D]'
            }`}
          >
            {crossCheck.unusedReferences.length + crossCheck.orphanCitations.length}
          </div>
          <div className="text-[10px] text-[#707884]">Cross-Check</div>
        </div>
      </div>

      {/* Bidirectional Citation Cross-Check */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center gap-1.5">
          <Link2Off className="w-3.5 h-3.5 text-[#9B1C2E]" />
          <h3 className="text-xs font-bold text-[#1C1F24]">
            Bidirectional Citation Cross-Check
          </h3>
        </div>

        <div className="p-3.5 space-y-3 text-xs">
          <div>
            <div className="font-bold text-[#1C1F24] mb-1">
              Unused References ({crossCheck.unusedReferences.length})
              <span className="ml-1 font-normal text-[11px] text-[#707884]">
                — Listed in bibliography, never cited in text
              </span>
            </div>
            {crossCheck.unusedReferences.length === 0 ? (
              <div className="inline-flex items-center gap-1 text-[11px] text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Every bibliography reference is cited at least once in the manuscript.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {crossCheck.unusedReferences.map((r) => (
                  <li
                    key={r.id}
                    className="p-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#991B1B]"
                  >
                    <strong>
                      {r.firstAuthorLast || 'Entry'} ({r.year || 'n.d.'})
                    </strong>
                    : {r.title || r.raw.slice(0, 110)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-2 border-t border-[#EFECE4]">
            <div className="font-bold text-[#1C1F24] mb-1">
              Orphan In-Text Citations ({crossCheck.orphanCitations.length})
              <span className="ml-1 font-normal text-[11px] text-[#707884]">
                — Cited in text, missing from bibliography
              </span>
            </div>
            {crossCheck.orphanCitations.length === 0 ? (
              <div className="inline-flex items-center gap-1 text-[11px] text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Every in-text citation matches an entry in the bibliography.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {crossCheck.orphanCitations.map((c) => (
                  <li
                    key={c.id}
                    className="p-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#991B1B]"
                  >
                    <strong className="font-mono-code">{c.fullParen}</strong> (in{' '}
                    <span className="capitalize">{c.section}</span>) — no matching reference entry found.
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* In-Text Pechenik Errors */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileWarning className="w-3.5 h-3.5 text-[#B45309]" />
            <h3 className="text-xs font-bold text-[#1C1F24]">
              In-Text Citation Errors ({inTextErrors.length})
            </h3>
          </div>
          <span className="text-[10px] font-mono-code text-[#707884]">
            (Last, Year) • (A and B, Year) • (Last et al., Year)
          </span>
        </div>

        <div className="p-3.5">
          {inTextErrors.length === 0 ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4" />
              All {citations.length} in-text citations follow Biola Pechenik QuickGuide rules.
            </div>
          ) : (
            <ul className="space-y-2">
              {inTextErrors.map((err, i) => (
                <li
                  key={i}
                  className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#78350F]"
                >
                  <div className="font-bold font-mono-code text-[#92400E]">{err.citationText}</div>
                  <div className="mt-0.5">{err.message}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Reference List Pechenik Errors */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#9B1C2E]" />
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Reference List Formatting &amp; Mechanics ({referenceListErrors.length})
            </h3>
          </div>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
              hasExplicitTypeDistinction
                ? 'bg-[#DCFCE7] text-[#166534]'
                : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {hasExplicitTypeDistinction ? 'Primary/Review Split OK' : 'No Primary/Review Split'}
          </span>
        </div>

        <div className="p-3.5">
          {references.length === 0 ? (
            <p className="text-xs text-[#707884]">No reference list detected.</p>
          ) : referenceListErrors.length === 0 ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4" />
              All {references.length} bibliography entries conform to Pechenik Ch. 5 rules.
            </div>
          ) : (
            <ul className="space-y-2">
              {referenceListErrors.map((err, i) => (
                <li
                  key={i}
                  className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E3E0D7] text-[11px] text-[#374151] flex items-start gap-2"
                >
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                      err.severity === 'high' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                    }`}
                  />
                  <div>
                    <span className="font-bold text-[#1C1F24]">
                      {err.refLabel || 'Bibliography Mechanics'}:
                    </span>{' '}
                    {err.message}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Biological Naming Check */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center gap-1.5">
          <Dna className="w-3.5 h-3.5 text-[#15803D]" />
          <h3 className="text-xs font-bold text-[#1C1F24]">
            Biological Naming Check ({bioNamingErrors.length})
          </h3>
        </div>
        <div className="p-3.5">
          {bioNamingErrors.length === 0 ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4" />
              No capitalized mid-sentence common names or un-italicized Latin binomials flagged.
            </div>
          ) : (
            <ul className="space-y-2">
              {bioNamingErrors.map((err, i) => (
                <li
                  key={i}
                  className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#78350F]"
                >
                  <strong className="font-mono-code">{err.term}</strong>: {err.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
