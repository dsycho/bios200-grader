import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Download,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Pencil,
  Check,
} from 'lucide-react';
import { computeEffectiveScores } from '../utils/exporters.js';
import { VERIFICATION_STATUS } from '../utils/sourceVerifier.js';
import { TOTAL_RUBRIC_POINTS } from '../data/rubric.js';

export default function StudentSidebar({
  students,
  selectedId,
  config,
  isUploading,
  uploadError,
  uploadProgress,
  onSelectStudent,
  onUploadFiles,
  onRenameStudent,
  onRemoveStudent,
  onExportAllCsv,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [nameDraft, setNameDraft] = useState('');

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
      /\.(docx|pdf)$/i.test(f.name),
    );
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      onUploadFiles(files);
    }
    e.target.value = '';
  };

  const startRename = (e, st) => {
    e.stopPropagation();
    setEditingId(st.id);
    setNameDraft(st.studentName);
  };

  const commitRename = (e, id) => {
    e?.stopPropagation();
    if (nameDraft.trim()) {
      onRenameStudent(id, nameDraft.trim());
    }
    setEditingId(null);
  };

  const getVerificationSummary = (st) => {
    const refs = st.layer2.references;
    if (refs.length === 0) return { label: 'No Refs', tone: 'muted' };
    const vals = Object.values(st.verifications || {});
    if (vals.length === 0) return { label: 'Unverified', tone: 'pending' };
    const bad = vals.filter(
      (v) =>
        v.status === VERIFICATION_STATUS.FABRICATED ||
        v.status === VERIFICATION_STATUS.MISMATCH,
    ).length;
    if (bad > 0) return { label: `${bad} Flagged`, tone: 'error' };
    const outOfDate = vals.filter((v) => v.status === VERIFICATION_STATUS.OUT_OF_DATE).length;
    if (outOfDate > 0) return { label: `${outOfDate} Old`, tone: 'warn' };
    if (vals.length < refs.length) return { label: `${vals.length}/${refs.length} Checked`, tone: 'pending' };
    return { label: 'Verified', tone: 'ok' };
  };

  return (
    <aside className="w-72 shrink-0 border-r border-[#E3E0D7] bg-[#FAF9F6] flex flex-col h-full overflow-hidden">
      {/* Batch Upload Dropzone */}
      <div className="p-3 border-b border-[#E3E0D7] space-y-2">
        <div
          id="dropzone-upload"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-lg border-2 border-dashed p-3.5 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-[#9B1C2E] bg-[#FDF2F4]'
              : 'border-[#D5D0C3] bg-white hover:border-[#9B1C2E]/60 hover:bg-[#FFFEFB]'
          }`}
        >
          <input
            ref={fileInputRef}
            id="input-file-upload"
            type="file"
            accept=".pdf,.docx"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
          <Upload className="w-4 h-4 mx-auto text-[#9B1C2E] mb-1.5" />
          <div className="text-xs font-semibold text-[#1C1F24]">
            {isUploading ? 'Parsing documents…' : 'Drop .pdf or .docx papers'}
          </div>
          <div id="upload-progress" className="text-[11px] text-[#707884] mt-0.5" aria-live="polite">
            {isUploading && uploadProgress ? uploadProgress : 'Batch upload supported • Turnitin PDFs too • 100% local parsing'}
          </div>
        </div>

        {uploadError && (
          <div className="p-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#991B1B] whitespace-pre-line">
            {uploadError}
          </div>
        )}
      </div>

      {/* Queue Header */}
      <div className="px-3.5 py-2 flex items-center justify-between border-b border-[#E3E0D7]/70 bg-[#F4F2EC]">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#707884]">
          Student Queue ({students.length})
        </span>
      </div>

      {/* Student Cards */}
      <div className="flex-1 overflow-y-auto workbench-scroll p-2 space-y-1.5">
        {students.length === 0 ? (
          <div className="px-3 py-10 text-center text-xs text-[#707884] space-y-2">
            <FileText className="w-7 h-7 mx-auto text-[#C5BFB2]" />
            <p className="font-medium text-[#4A515B]">No papers loaded yet</p>
            <p className="text-[11px] leading-relaxed">
              Upload one or more student <code className="font-mono-code">.docx</code> or <code className="font-mono-code">.pdf</code> drafts above to begin grading.
            </p>
          </div>
        ) : (
          students.map((st) => {
            const isSelected = st.id === selectedId;
            const eff = computeEffectiveScores(st.grading, st.pointOverrides, st.rowDeductions);
            const wc = st.layer1.split.manuscriptWordCount;
            const wcOk = wc >= config.minWords;
            const ver = getVerificationSummary(st);
            const priority = st.stylometry.reviewPriority;

            return (
              <div
                key={st.id}
                id={`student-card-${st.id}`}
                onClick={() => onSelectStudent(st.id)}
                className={`group rounded-lg border p-2.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white border-[#9B1C2E] shadow-xs ring-1 ring-[#9B1C2E]/15'
                    : 'bg-white/75 border-[#E3E0D7] hover:bg-white hover:border-[#C8C3B5]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {editingId === st.id ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={nameDraft}
                          autoFocus
                          onChange={(e) => setNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(e, st.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="w-full text-xs font-semibold px-1.5 py-0.5 rounded border border-[#9B1C2E] bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => commitRename(e, st.id)}
                          className="p-0.5 text-[#15803D] hover:bg-[#DCFCE7] rounded cursor-pointer"
                          title="Save name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-[#1C1F24] truncate">
                          {st.studentName}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => startRename(e, st)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-[#707884] hover:text-[#1C1F24] rounded transition-opacity cursor-pointer"
                          title="Edit student name"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="text-[10px] text-[#707884] truncate font-mono-code mt-0.5">
                      {st.fileName}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold font-mono-code text-[#1C1F24]">
                      {eff.totalScore}
                      <span className="text-[10px] font-normal text-[#707884]">/{TOTAL_RUBRIC_POINTS}</span>
                    </div>
                    <span
                      className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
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

                {/* Compact Metric Badges */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono-code font-medium ${
                      wcOk ? 'bg-[#F0FDF4] text-[#166534]' : 'bg-[#FEF2F2] text-[#991B1B]'
                    }`}
                  >
                    {wc.toLocaleString()}w
                  </span>

                  <span className="px-1.5 py-0.5 rounded bg-[#F3F4F6] text-[#374151] font-mono-code">
                    {st.layer2.references.length} refs
                  </span>

                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-medium ${
                      ver.tone === 'ok'
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : ver.tone === 'error'
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : ver.tone === 'warn'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#EFECE4] text-[#4A515B]'
                    }`}
                  >
                    {ver.tone === 'ok' && <CheckCircle2 className="w-2.5 h-2.5" />}
                    {ver.tone === 'error' && <AlertTriangle className="w-2.5 h-2.5" />}
                    {ver.tone === 'pending' && <Clock className="w-2.5 h-2.5" />}
                    {ver.label}
                  </span>

                  {priority !== 'Low' && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold ${
                        priority === 'High'
                          ? 'bg-[#FFEDD5] text-[#9A3412]'
                          : 'bg-[#FEF9C3] text-[#854D0E]'
                      }`}
                    >
                      {priority} Priority
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveStudent(st.id);
                    }}
                    className="ml-auto opacity-0 group-hover:opacity-100 p-0.5 text-[#9CA3AF] hover:text-[#B91C1C] transition-opacity cursor-pointer"
                    title="Remove paper"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Export All Grades CSV */}
      <div className="p-3 border-t border-[#E3E0D7] bg-white">
        <button
          id="btn-export-all-csv"
          type="button"
          disabled={students.length === 0}
          onClick={onExportAllCsv}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#1C1F24] hover:bg-[#313640] disabled:bg-[#D1D5DB] disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export All Grades (CSV)
        </button>
      </div>
    </aside>
  );
}
