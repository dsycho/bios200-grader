import React from 'react';
import { X, BookOpen } from 'lucide-react';
import {
  BIOS200_RUBRIC,
  GRADING_SCALE,
  TOTAL_RUBRIC_POINTS,
  LOCKED_GRADING_STANDARD,
} from '../data/rubric.js';

export default function RubricModal({ onClose }) {
  const std = LOCKED_GRADING_STANDARD;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rubric-modal-title"
    >
      <div className="bg-white rounded-xl border border-[#E3E0D7] shadow-2xl w-full max-w-3xl max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3E0D7] flex items-center justify-between bg-[#FAF9F6]">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#9B1C2E]" />
            <h2 id="rubric-modal-title" className="text-sm font-bold text-[#1C1F24]">
              BIOS 200 Locked Master Rubric ({TOTAL_RUBRIC_POINTS} pts) &amp; Grading Standard
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-[#EFECE4] text-[#4A515B] cursor-pointer"
            aria-label="Close rubric modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto workbench-scroll space-y-5 text-xs">
          {/* Grading Philosophy */}
          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[#1E3A8A] leading-relaxed">
            <strong>Locked Standard ({std.version}):</strong> {std.philosophy}
          </div>

          {/* Master Grading Scale */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#707884] mb-2">
              Master Grading Scale
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {GRADING_SCALE.map((row) => (
                <div key={row.letter} className="rounded-lg border border-[#E3E0D7] bg-[#FAF9F6] p-2 text-center">
                  <div className="text-sm font-bold text-[#1C1F24]">{row.letter}</div>
                  <div className="font-mono-code text-[11px] text-[#9B1C2E] font-semibold">
                    {row.minPct}–{row.maxPct}%
                  </div>
                  <div className="font-mono-code text-[10px] text-[#707884]">
                    {row.minPts}–{row.maxPts} pts
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 6 Rubric Sections */}
          <div className="space-y-3">
            {BIOS200_RUBRIC.map((sec) => (
              <div key={sec.id} className="rounded-xl border border-[#E3E0D7] overflow-hidden">
                <div className="px-3.5 py-2 bg-[#FAF9F6] border-b border-[#E3E0D7] flex items-center justify-between">
                  <span className="font-bold text-[#1C1F24]">
                    {sec.number}. {sec.title}
                  </span>
                  <div className="flex items-center gap-2">
                    {sec.biblicalQuotesPermitted && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534]">
                        Biblical Quotes Permitted
                      </span>
                    )}
                    <span className="font-mono-code font-bold text-[#9B1C2E]">{sec.maxPoints} pts</span>
                  </div>
                </div>
                <ul className="divide-y divide-[#EFECE4]">
                  {sec.criteria.map((c) => (
                    <li key={c.id} className="px-3.5 py-2 flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-[#1C1F24]">{c.name}</div>
                        <div className="text-[11px] text-[#4A515B] mt-0.5">{c.tiers.exceptional}</div>
                      </div>
                      <span className="font-mono-code font-bold text-[#4A515B] shrink-0">
                        {c.maxPoints} pts
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Locked Deterministic Caps & Class-Wide Waivers */}
          <div className="rounded-xl border border-[#E3E0D7] bg-[#FAF9F6] p-3.5 space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#707884]">
              Locked Deterministic Caps &amp; Class-Wide Waivers
            </h3>
            <p>
              <strong>Turnitin 10-Word Floor:</strong> Excludes bibliographies, Scripture quotes/references, and technical/statistical terms. &lt;{std.originality.floorWords} words = 0 pts • {std.originality.patchwritingMinWords}–{std.originality.patchwritingMaxWords} words = -{std.originality.patchwritingDeduction} • {std.originality.verbatimMinWords}+ words = 0/2 Voice &amp; Originality (-1.5 to -2.0 in Body).
            </p>
            <p>
              <strong>Scientific Voice Caps:</strong> Acronyms -{std.scientificVoice.acronymErrorDeduction} each (no defined-but-unused penalty; Abstract→Intro waived) • &ldquo;prove&rdquo; -{std.scientificVoice.proveSingleDeduction} once / -{std.scientificVoice.proveSystemicCap.toFixed(1)} flat paper-wide • Direct quotes -{std.scientificVoice.directQuoteSingleSource} (1 source) / -{std.scientificVoice.directQuoteMultiSourceCap.toFixed(1)} flat (2+ sources) / -{std.scientificVoice.directQuoteBlockDeduction.toFixed(1)} (block quote) • Duplicated paragraphs -{std.activeDeductions.duplicatedParagraphDeduction} • Binomial nomenclature -{std.activeDeductions.binomialNomenclatureDeduction}.
            </p>
            <p>
              <strong>Pechenik &amp; Bibliography:</strong>{' '}
              <code className="font-mono-code">
                Last, F.M., and Last, F.M. Year. Sentence-case title. Journal Vol(Issue):Pages. https://doi.org/...
              </code>{' '}
              (&ldquo;and&rdquo; required; consistent full multi-word journals waived; Bib 6b cap -{std.pechenik.bibFormatCap}; missing hanging indents or alphabetization = Bib 6c Developing 3.0/6; year mismatches capped -{std.pechenik.yearMismatchIsolatedDeduction}/-{std.pechenik.yearMismatchSystemicCap.toFixed(1)} in Body without double-counting).
            </p>
            <p>
              <strong>Class-Wide Waivers (0 pts coaching tips only):</strong> Primary vs. review tagging/highlighting, borderline ~10-year sources, end-of-block citations within cited blocks, page-numbering glitches &amp; orphaned headings, consistent italicization &amp; colon spacing, apostrophes/US-UK/hyphenation/ordinals/conversational phrasing, prose typos (except author surnames), and Faith &amp; Science formal literary-genre/historical-context commentary.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
