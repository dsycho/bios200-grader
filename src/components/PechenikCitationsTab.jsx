import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Link2Off,
  FileWarning,
  Dna,
  BookOpen,
  Info,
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

  const trulyUnused = crossCheck.trulyUnusedReferences ?? crossCheck.unusedReferences;
  const trulyOrphans = crossCheck.trulyOrphanCitations ?? crossCheck.orphanCitations;
  const yearMismatches = crossCheck.yearMismatchPairs || [];
  const authorTypos = crossCheck.authorTypoPairs || [];
  const activeRefListErrors = referenceListErrors.filter((e) => !e.waived);
  const waivedRefTips = referenceListErrors.filter((e) => e.waived);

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
              inTextErrors.length + yearMismatches.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {inTextErrors.length + yearMismatches.length}
          </div>
          <div className="text-[10px] text-[#707884]">In-Text Errs</div>
        </div>
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div
            className={`text-sm font-bold font-mono-code ${
              activeRefListErrors.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {activeRefListErrors.length}
          </div>
          <div className="text-[10px] text-[#707884]">Ref List Errs</div>
        </div>
        <div className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2">
          <div
            className={`text-sm font-bold font-mono-code ${
              trulyUnused.length + trulyOrphans.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {trulyUnused.length + trulyOrphans.length}
          </div>
          <div className="text-[10px] text-[#707884]">Unmatched</div>
        </div>
      </div>

      {/* Bidirectional Citation Cross-Check */}
      <div className="rounded-xl border border-[#E3E0D7] bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center gap-1.5">
          <Link2Off className="w-3.5 h-3.5 text-[#9B1C2E]" />
          <h3 className="text-xs font-bold text-[#1C1F24]">
            Bidirectional Citation Reconciliation
          </h3>
        </div>

        <div className="p-3.5 space-y-3 text-xs">
          {(yearMismatches.length > 0 || authorTypos.length > 0) && (
            <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] space-y-1.5 text-[11px] text-[#78350F]">
              <div className="font-bold text-[#92400E]">
                Reconciled Mismatches (Anti-Double-Counting Active)
              </div>
              <p className="text-[10.5px]">
                These pairs still count toward the 10-source eligibility minimum and are never cascaded into unused/missing reference deductions.
              </p>
              <ul className="space-y-1 list-disc pl-4">
                {yearMismatches.map((p, idx) => (
                  <li key={`ym-${idx}`}>
                    <strong>Year mismatch (Body Citation Mechanics):</strong> text cites{' '}
                    <code className="font-mono-code">{p.citation.fullParen}</code>, bibliography lists{' '}
                    <strong>{p.reference.firstAuthorLast} ({p.reference.year})</strong>.
                  </li>
                ))}
                {authorTypos.map((p, idx) => (
                  <li key={`at-${idx}`}>
                    <strong>Author surname typo:</strong> text cites{' '}
                    <code className="font-mono-code">{p.citation.fullParen}</code>, bibliography lists{' '}
                    <strong>{p.reference.firstAuthorLast} ({p.reference.year})</strong>.
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <div className="font-bold text-[#1C1F24] mb-1">
              Truly Unused References ({trulyUnused.length})
              <span className="ml-1 font-normal text-[11px] text-[#707884]">
                — Listed in bibliography, never cited in text (-2.0 each)
              </span>
            </div>
            {trulyUnused.length === 0 ? (
              <div className="inline-flex items-center gap-1 text-[11px] text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Every bibliography reference is accounted for in the manuscript.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {trulyUnused.map((r) => (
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
              Truly Orphan In-Text Citations ({trulyOrphans.length})
              <span className="ml-1 font-normal text-[11px] text-[#707884]">
                — Cited in text, missing from bibliography (-2.0 per source)
              </span>
            </div>
            {trulyOrphans.length === 0 ? (
              <div className="inline-flex items-center gap-1 text-[11px] text-[#15803D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Every in-text citation reconciles with an entry in the bibliography.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {trulyOrphans.map((c) => (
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
        <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#9B1C2E]" />
            <h3 className="text-xs font-bold text-[#1C1F24]">
              Reference List Formatting &amp; Mechanics ({activeRefListErrors.length})
            </h3>
          </div>
          <span
            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
              hasExplicitTypeDistinction
                ? 'bg-[#DCFCE7] text-[#166534]'
                : 'bg-[#DBEAFE] text-[#1E40AF]'
            }`}
          >
            {hasExplicitTypeDistinction ? 'Primary/Review Tagged' : 'Tagging Waived (0 pts tip)'}
          </span>
        </div>

        <div className="p-3.5 space-y-2">
          {references.length === 0 ? (
            <p className="text-xs text-[#707884]">No reference list detected.</p>
          ) : activeRefListErrors.length === 0 ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#15803D]">
              <CheckCircle2 className="w-4 h-4" />
              All {references.length} bibliography entries conform to locked Pechenik Ch. 5 rules.
            </div>
          ) : (
            <ul className="space-y-2">
              {activeRefListErrors.map((err, i) => (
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

          {waivedRefTips.length > 0 && (
            <ul className="space-y-1.5 pt-1">
              {waivedRefTips.map((tip, i) => (
                <li
                  key={`tip-${i}`}
                  className="p-2 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] text-[#1E3A8A] flex items-start gap-2"
                >
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1D4ED8]" />
                  <span>{tip.message}</span>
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
              No capitalized species epithets or un-italicized Latin binomials flagged.
            </div>
          ) : (
            <ul className="space-y-2">
              {bioNamingErrors.map((err, i) => {
                const isTip = err.rule === 'capitalized_common_name';
                return (
                  <li
                    key={i}
                    className={`p-2.5 rounded-lg border text-[11px] ${
                      isTip
                        ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                        : 'bg-[#FFFBEB] border-[#FDE68A] text-[#78350F]'
                    }`}
                  >
                    <strong className="font-mono-code">{err.term}</strong>
                    {isTip ? ' (0 pts tip): ' : ' (-0.5): '}
                    {err.message}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
