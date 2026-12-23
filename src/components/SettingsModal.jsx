import React, { useState } from 'react';
import { X, KeyRound, SlidersHorizontal, Shield, RotateCcw } from 'lucide-react';
import { DEFAULT_CONFIG, GEMINI_MODELS } from '../data/rubric.js';

export default function SettingsModal({ config, onSave, onClose }) {
  const [draft, setDraft] = useState({ ...config });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      ...draft,
      minWords: Math.max(200, Number(draft.minWords) || 2000),
      minSources: Math.max(1, Number(draft.minSources) || 10),
      recencyYears: Math.max(1, Number(draft.recencyYears) || 10),
      minPrimary: Number(draft.minPrimary) === 4 ? 4 : 5,
      minReviews: Math.max(0, Number(draft.minReviews) || 2),
      autoVerifySources: draft.autoVerifySources !== false,
      geminiApiKey: (draft.geminiApiKey || '').trim(),
      geminiModel: draft.geminiModel || 'gemini-helium',
    });
    onClose();
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_CONFIG, geminiApiKey: draft.geminiApiKey });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white rounded-xl border border-[#E3E0D7] shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E3E0D7] flex items-center justify-between bg-[#FAF9F6]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#9B1C2E]" />
            <h2 id="settings-modal-title" className="text-sm font-bold text-[#1C1F24]">
              Grading Rules &amp; Gemini API Configuration
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-[#EFECE4] text-[#4A515B] cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto workbench-scroll">
          {/* Assignment Compliance Rules */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#707884]">
                Assignment Compliance Rules
              </h3>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#707884] hover:text-[#1C1F24] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Defaults
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[#1C1F24]">
                  Min Word Count (Excl. Bib)
                </span>
                <input
                  id="input-min-words"
                  type="number"
                  min={200}
                  step={50}
                  value={draft.minWords}
                  onChange={(e) => setDraft({ ...draft, minWords: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D8D4C9] px-3 py-1.5 text-sm font-mono-code focus:outline-none focus:border-[#9B1C2E]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#1C1F24]">
                  Min Peer-Reviewed Sources
                </span>
                <input
                  id="input-min-sources"
                  type="number"
                  min={1}
                  value={draft.minSources}
                  onChange={(e) => setDraft({ ...draft, minSources: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D8D4C9] px-3 py-1.5 text-sm font-mono-code focus:outline-none focus:border-[#9B1C2E]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#1C1F24]">
                  Source Recency Window (Years)
                </span>
                <input
                  id="input-recency-years"
                  type="number"
                  min={1}
                  max={50}
                  value={draft.recencyYears}
                  onChange={(e) => setDraft({ ...draft, recencyYears: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D8D4C9] px-3 py-1.5 text-sm font-mono-code focus:outline-none focus:border-[#9B1C2E]"
                />
                <span className="text-[11px] text-[#707884]">
                  Flags sources published before {new Date().getFullYear() - (Number(draft.recencyYears) || 10)}
                </span>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#1C1F24]">
                  Min Review Articles
                </span>
                <input
                  id="input-min-reviews"
                  type="number"
                  min={0}
                  value={draft.minReviews}
                  onChange={(e) => setDraft({ ...draft, minReviews: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#D8D4C9] px-3 py-1.5 text-sm font-mono-code focus:outline-none focus:border-[#9B1C2E]"
                />
              </label>
            </div>

            {/* Toggleable Min Primary Research Articles: 4 vs 5 */}
            <div className="pt-1">
              <span className="text-xs font-medium text-[#1C1F24] block mb-1.5">
                Min Primary Research Articles Requirement
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="btn-primary-min-4"
                  type="button"
                  onClick={() => setDraft({ ...draft, minPrimary: 4 })}
                  className={`text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    Number(draft.minPrimary) === 4
                      ? 'border-[#9B1C2E] bg-[#FDF2F4] text-[#7A1322]'
                      : 'border-[#E3E0D7] bg-white text-[#4A515B] hover:bg-[#FAF9F6]'
                  }`}
                >
                  <div className="font-bold">4 Primary Articles</div>
                  <div className="text-[11px] opacity-80">Review Paper Grading Guidelines</div>
                </button>
                <button
                  id="btn-primary-min-5"
                  type="button"
                  onClick={() => setDraft({ ...draft, minPrimary: 5 })}
                  className={`text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    Number(draft.minPrimary) === 5
                      ? 'border-[#9B1C2E] bg-[#FDF2F4] text-[#7A1322]'
                      : 'border-[#E3E0D7] bg-white text-[#4A515B] hover:bg-[#FAF9F6]'
                  }`}
                >
                  <div className="font-bold">5 Primary Articles</div>
                  <div className="text-[11px] opacity-80">BIOS200 Master Rubric Sec. 6</div>
                </button>
              </div>
            </div>

            {/* Verify every bibliography on upload */}
            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input
                id="chk-auto-verify"
                type="checkbox"
                checked={draft.autoVerifySources !== false}
                onChange={(e) => setDraft({ ...draft, autoVerifySources: e.target.checked })}
                className="mt-0.5 accent-[#9B1C2E]"
              />
              <span className="text-xs text-[#1C1F24]">
                <span className="font-medium block">Verify sources automatically after upload</span>
                <span className="text-[11px] text-[#707884]">
                  Runs Verify All for each paper as soon as it loads. Only the reference list (authors, titles, DOIs) is
                  sent to CrossRef and OpenAlex; the paper's text stays in your browser.
                </span>
              </span>
            </label>
          </section>

          <hr className="border-[#E3E0D7]" />

          {/* Gemini API Settings */}
          <section className="space-y-3">
            <div className="flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#9B1C2E]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#707884]">
                Gemini Deep Rubric Grading (Optional)
              </h3>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-[#1C1F24]">
                Gemini API Key (stored exclusively in browser localStorage)
              </span>
              <input
                id="input-gemini-key"
                type="password"
                placeholder="AIza..."
                value={draft.geminiApiKey}
                onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#D8D4C9] px-3 py-1.5 text-sm font-mono-code focus:outline-none focus:border-[#9B1C2E]"
              />
            </label>

            <div>
              <span className="text-xs font-medium text-[#1C1F24] block mb-1.5">
                Gemini Model Selector
              </span>
              <div className="space-y-1.5">
                {GEMINI_MODELS.map((m) => (
                  <label
                    key={m.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      draft.geminiModel === m.id
                        ? 'border-[#9B1C2E] bg-[#FDF2F4]'
                        : 'border-[#E3E0D7] hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="geminiModel"
                      value={m.id}
                      checked={draft.geminiModel === m.id}
                      onChange={() => setDraft({ ...draft, geminiModel: m.id })}
                      className="mt-0.5 accent-[#9B1C2E]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold font-mono-code text-[#1C1F24]">{m.label}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EFECE4] text-[#4A515B]">
                          {m.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#707884] mt-0.5">{m.description}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2 p-3 rounded-lg bg-[#F6F5F0] border border-[#E3E0D7] text-[11px] text-[#4A515B]">
              <Shield className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <p>
                <strong>Privacy Guarantee:</strong> Document parsing, word splitting, Pechenik linting, file forensics, and stylometry execute 100% locally. External requests occur only when you click <em>Verify All Sources</em> (CrossRef/OpenAlex metadata) or <em>Run Full Rubric Grade</em> (Gemini API directly from your browser; deprecated sampling parameters are never sent).
              </p>
            </div>
          </section>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium text-[#4A515B] hover:bg-[#EFECE4] cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="btn-save-settings"
              type="submit"
              className="px-4 py-1.5 rounded-md text-xs font-semibold bg-[#9B1C2E] hover:bg-[#7A1322] text-white cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
