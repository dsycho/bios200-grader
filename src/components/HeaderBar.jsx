import React from 'react';
import {
  BookOpen,
  Settings,
  ShieldCheck,
  FlaskConical,
  Download,
} from 'lucide-react';

export default function HeaderBar({
  config,
  studentCount,
  onOpenSettings,
  onOpenRubricModal,
  onExportCsv,
}) {
  return (
    <header className="h-14 shrink-0 border-b border-[#E3E0D7] bg-white px-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-[#9B1C2E] text-white flex items-center justify-center shrink-0 shadow-xs">
          <FlaskConical className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h1 className="text-sm font-bold tracking-tight text-[#1C1F24] truncate">
            BIOS200 Review Paper Grader &amp; Integrity Assistant
          </h1>
          <div className="flex items-center gap-2 text-[11px] text-[#707884]">
            <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
              <ShieldCheck className="w-3 h-3" />
              Local &amp; Privacy-First
            </span>
            <span>•</span>
            <span>Master Rubric (140 pts)</span>
            <span>•</span>
            <span>Biola Pechenik Style</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          id="btn-rubric-reference"
          type="button"
          onClick={onOpenRubricModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-[#F6F5F0] text-[#1C1F24] border border-[#E3E0D7] transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#4A515B]" />
          Master Rubric
        </button>

        {studentCount > 0 && (
          <button
            id="btn-export-csv-header"
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-[#F6F5F0] text-[#1C1F24] border border-[#E3E0D7] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#4A515B]" />
            Export CSV
          </button>
        )}

        <button
          id="btn-open-settings"
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#1C1F24] hover:bg-[#313640] text-white transition-colors cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          Rules &amp; API
          <span className="ml-1 px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-mono-code">
            {config.geminiApiKey ? config.geminiModel : 'Local Only'}
          </span>
        </button>
      </div>
    </header>
  );
}
