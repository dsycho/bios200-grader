import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardCheck,
  SearchCheck,
  BookMarked,
  ShieldAlert,
  Upload,
  FileText,
} from 'lucide-react';
import { DEFAULT_CONFIG } from './data/rubric.js';
import { parseUploadedFile, detectPaperTitle } from './utils/documentParser.js';
import { runLayer1Analysis } from './utils/complianceAndForensics.js';
import { runLayer2Analysis } from './utils/pechenikLinter.js';
import { runWritingConsistencyAnalysis } from './utils/writingConsistency.js';
import { verifyAllReferences, verifySingleReference } from './utils/sourceVerifier.js';
import { runStylometryAnalysis } from './utils/stylometry.js';
import { computeDeterministicBaseline, runGeminiGrading } from './utils/geminiGrader.js';
import {
  generateStudentMarkdownReport,
  generateBatchCsv,
  downloadTextFile,
} from './utils/exporters.js';

import HeaderBar from './components/HeaderBar.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import RubricModal from './components/RubricModal.jsx';
import StudentSidebar from './components/StudentSidebar.jsx';
import PaperViewer from './components/PaperViewer.jsx';
import GradingReportTab from './components/GradingReportTab.jsx';
import SourceVerifierTab from './components/SourceVerifierTab.jsx';
import PechenikCitationsTab from './components/PechenikCitationsTab.jsx';
import ForensicsSignalsTab from './components/ForensicsSignalsTab.jsx';

const CONFIG_STORAGE_KEY = 'bios200_grader_config_v1';

function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function analyzePaperRecord(rawPaper, config, existingState = {}) {
  const manualSplitIndex = existingState.manualSplitIndex ?? null;
  const verifications = existingState.verifications || {};
  const pointOverrides = existingState.pointOverrides || {};
  const rowDeductions = existingState.rowDeductions || [];

  const paperTitle = rawPaper.paperTitle || detectPaperTitle(rawPaper.rawText, rawPaper.studentName);
  const enrichedPaper = { ...rawPaper, paperTitle };

  const layer1 = runLayer1Analysis(enrichedPaper, config, manualSplitIndex);
  const layer2 = runLayer2Analysis(layer1, config);
  const writingConsistency = runWritingConsistencyAnalysis(layer1, layer2, config);
  const stylometry = runStylometryAnalysis(layer1, layer2, verifications, writingConsistency);
  const baseline = computeDeterministicBaseline(
    enrichedPaper,
    layer1,
    layer2,
    verifications,
    stylometry,
    config,
    writingConsistency,
  );

  // Preserve Gemini full grade if previously executed and split didn't invalidate it
  const grading =
    existingState.preserveGemini && existingState.grading?.source === 'gemini_full_grade'
      ? {
          ...existingState.grading,
          sourceCounts: baseline.sourceCounts,
        }
      : baseline;

  return {
    ...enrichedPaper,
    manualSplitIndex,
    verifications,
    pointOverrides,
    rowDeductions,
    layer1,
    layer2,
    writingConsistency,
    stylometry,
    grading,
  };
}

const INSPECTOR_TABS = [
  { id: 'report', label: 'Grading Report', icon: ClipboardCheck },
  { id: 'sources', label: 'Source Verifier', icon: SearchCheck },
  { id: 'pechenik', label: 'Pechenik & Citations', icon: BookMarked },
  { id: 'forensics', label: 'Forensics & AI Signals', icon: ShieldAlert },
];

export default function App() {
  const [config, setConfig] = useState(loadSavedConfig);
  const [students, setStudents] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeTab, setActiveTab] = useState('report');

  const [showSettings, setShowSettings] = useState(false);
  const [showRubric, setShowRubric] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadProgress, setUploadProgress] = useState('');

  const [verifyingByStudent, setVerifyingByStudent] = useState({});
  const [geminiLoadingId, setGeminiLoadingId] = useState(null);
  const [geminiErrorByStudent, setGeminiErrorByStudent] = useState({});
  const emptyFileInputRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore storage quota issues
    }
  }, [config]);

  const selectedStudent = students.find((s) => s.id === selectedId) || students[0] || null;

  const handleSaveConfig = (newConfig) => {
    setConfig(newConfig);
    setStudents((prev) =>
      prev.map((st) =>
        analyzePaperRecord(st, newConfig, {
          manualSplitIndex: st.manualSplitIndex,
          verifications: st.verifications,
          pointOverrides: st.pointOverrides,
          rowDeductions: st.rowDeductions,
          grading: st.grading,
          preserveGemini: true,
        }),
      ),
    );
  };

  const handleUploadFiles = async (files) => {
    setIsUploading(true);
    setUploadError('');
    let usedOcr = false;
    try {
      const parsedRecords = [];
      const failures = [];
      // A file that cannot be read is reported and skipped; the rest of the batch still loads
      for (const file of files) {
        try {
          setUploadProgress(`Reading "${file.name}"…`);
          const parsed = await parseUploadedFile(file, { onProgress: setUploadProgress });
          if (parsed.metadata?.textSource === 'ocr') usedOcr = true;
          const withId = {
            ...parsed,
            id: `paper-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          };
          parsedRecords.push(analyzePaperRecord(withId, config));
        } catch (err) {
          failures.push(err?.message || `Could not read "${file.name}".`);
        }
      }
      setStudents((prev) => [...prev, ...parsedRecords]);
      if (parsedRecords.length > 0) {
        setSelectedId(parsedRecords[0].id);
      }
      if (failures.length > 0) setUploadError(failures.join('\n'));
      // Check every bibliography against CrossRef/OpenAlex right away (sends only the reference list), one paper
      // at a time so a class set doesn't flood the services; each grade updates when its check finishes
      if (config.autoVerifySources !== false && parsedRecords.length > 0) {
        (async () => {
          for (const record of parsedRecords) {
            try {
              await handleVerifyAllSources(record.id, record);
            } catch {
              // a failed check leaves that paper unverified; Verify All can be run again by hand
            }
          }
        })();
      }
    } catch (err) {
      setUploadError(err?.message || 'Failed to parse one or more documents.');
    } finally {
      setIsUploading(false);
      setUploadProgress('');
      // Page reading keeps its OCR workers (and their memory) only for the batch
      if (usedOcr) import('./utils/pageOcr.js').then((m) => m.releaseOcr());
    }
  };

  const handleRenameStudent = (id, newName) => {
    setStudents((prev) =>
      prev.map((st) => (st.id === id ? { ...st, studentName: newName } : st)),
    );
  };

  const handleRemoveStudent = (id) => {
    setStudents((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleSetManualSplit = (studentId, splitIndex) => {
    setStudents((prev) =>
      prev.map((st) => {
        if (st.id !== studentId) return st;
        return analyzePaperRecord(st, config, {
          manualSplitIndex: splitIndex,
          verifications: {},
          pointOverrides: st.pointOverrides,
          rowDeductions: st.rowDeductions,
          preserveGemini: false,
        });
      }),
    );
  };

  const handleVerifyAllSources = async (studentId, record = null) => {
    // `record` lets a paper be verified right after upload, before it is in `students`
    const target = record || students.find((s) => s.id === studentId);
    if (!target) return;
    const refs = target.layer2.references;
    if (refs.length === 0) return;

    setVerifyingByStudent((prev) => ({
      ...prev,
      [studentId]: { completed: 0, total: refs.length },
    }));

    try {
      const resultsByRefId = await verifyAllReferences(
        refs,
        config,
        (prog) => {
          setVerifyingByStudent((prev) => ({
            ...prev,
            [studentId]: { completed: prog.completed, total: prog.total },
          }));
        },
        3,
      );

      setStudents((prev) =>
        prev.map((st) => {
          if (st.id !== studentId) return st;
          return analyzePaperRecord(st, config, {
            manualSplitIndex: st.manualSplitIndex,
            verifications: resultsByRefId,
            pointOverrides: st.pointOverrides,
            rowDeductions: st.rowDeductions,
            grading: st.grading,
            preserveGemini: false,
          });
        }),
      );
    } finally {
      setVerifyingByStudent((prev) => {
        const copy = { ...prev };
        delete copy[studentId];
        return copy;
      });
    }
  };

  const handleVerifySingleSource = async (studentId, ref) => {
    setVerifyingByStudent((prev) => ({
      ...prev,
      [studentId]: { completed: 0, total: 1 },
    }));
    try {
      const res = await verifySingleReference(ref, config);
      setStudents((prev) =>
        prev.map((st) => {
          if (st.id !== studentId) return st;
          const nextVer = { ...(st.verifications || {}), [ref.id]: res };
          return analyzePaperRecord(st, config, {
            manualSplitIndex: st.manualSplitIndex,
            verifications: nextVer,
            pointOverrides: st.pointOverrides,
            rowDeductions: st.rowDeductions,
            grading: st.grading,
            preserveGemini: false,
          });
        }),
      );
    } finally {
      setVerifyingByStudent((prev) => {
        const copy = { ...prev };
        delete copy[studentId];
        return copy;
      });
    }
  };

  const handleRunGemini = async (studentId) => {
    const target = students.find((s) => s.id === studentId);
    if (!target) return;

    setGeminiLoadingId(studentId);
    setGeminiErrorByStudent((prev) => ({ ...prev, [studentId]: '' }));

    try {
      const result = await runGeminiGrading(
        target,
        target.layer1,
        target.layer2,
        target.verifications,
        target.stylometry,
        config,
        target.writingConsistency,
      );
      setStudents((prev) =>
        prev.map((st) =>
          st.id === studentId
            ? {
                ...st,
                grading: result,
                pointOverrides: {},
              }
            : st,
        ),
      );
    } catch (err) {
      setGeminiErrorByStudent((prev) => ({
        ...prev,
        [studentId]: err?.message || 'Gemini grading failed.',
      }));
    } finally {
      setGeminiLoadingId(null);
    }
  };

  const handleUpdatePointOverride = (studentId, sectionId, value) => {
    setStudents((prev) =>
      prev.map((st) => {
        if (st.id !== studentId) return st;
        return {
          ...st,
          pointOverrides: {
            ...(st.pointOverrides || {}),
            [sectionId]: value === '' ? undefined : Number(value),
          },
        };
      }),
    );
  };

  const handleResetOverrides = (studentId) => {
    setStudents((prev) =>
      prev.map((st) => (st.id === studentId ? { ...st, pointOverrides: {}, rowDeductions: [] } : st)),
    );
  };

  // The instructor's own deductions, each under one rubric row (content judgments the automatic checks can't make)
  const handleAddRowDeduction = (studentId, deduction) => {
    setStudents((prev) =>
      prev.map((st) =>
        st.id === studentId
          ? { ...st, rowDeductions: [...(st.rowDeductions || []), { ...deduction, id: `rd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` }] }
          : st,
      ),
    );
  };

  const handleRemoveRowDeduction = (studentId, deductionId) => {
    setStudents((prev) =>
      prev.map((st) =>
        st.id === studentId ? { ...st, rowDeductions: (st.rowDeductions || []).filter((d) => d.id !== deductionId) } : st,
      ),
    );
  };

  const handleExportStudentMarkdown = (student) => {
    const md = generateStudentMarkdownReport(student, config);
    const slug = student.studentName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    downloadTextFile(`BIOS200_Report_${slug}.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleExportAllCsv = () => {
    if (students.length === 0) return;
    const csv = generateBatchCsv(students, config);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`BIOS200_Grades_${dateStamp}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F6F5F0] text-[#1C1F24]">
      <HeaderBar
        config={config}
        studentCount={students.length}
        onOpenSettings={() => setShowSettings(true)}
        onOpenRubricModal={() => setShowRubric(true)}
        onExportCsv={handleExportAllCsv}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Column 1: Left Student Queue Sidebar */}
        <StudentSidebar
          students={students}
          selectedId={selectedStudent?.id || null}
          config={config}
          isUploading={isUploading}
          uploadError={uploadError}
          uploadProgress={uploadProgress}
          onSelectStudent={setSelectedId}
          onUploadFiles={handleUploadFiles}
          onRenameStudent={handleRenameStudent}
          onRemoveStudent={handleRemoveStudent}
          onExportAllCsv={handleExportAllCsv}
        />

        {/* Columns 2 & 3: Center Paper Viewer + Right Tabbed Inspector */}
        {!selectedStudent ? (
          <div className="flex-1 flex items-center justify-center p-8 bg-[#F6F5F0]">
            <div className="max-w-lg text-center space-y-4 bg-white border border-[#E3E0D7] rounded-2xl p-8 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-[#FDF2F4] text-[#9B1C2E] flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-[#1C1F24]">
                Ready to Grade BIOS200 Review Papers
              </h2>
              <p className="text-sm text-[#4A515B] leading-relaxed">
                Upload or drop student <code className="font-mono-code">.docx</code> or <code className="font-mono-code">.pdf</code> drafts to run local word-count splitting, direct quotation scanning, file forensics, strict Biola Pechenik linting, writing &amp; acronym consistency checks, CrossRef/OpenAlex source verification, and 140-point Master Rubric grading.
              </p>
              <div className="pt-2 flex items-center justify-center gap-3">
                <input
                  ref={emptyFileInputRef}
                  type="file"
                  accept=".pdf,.docx"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) handleUploadFiles(files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  id="btn-upload-papers-empty"
                  type="button"
                  onClick={() => emptyFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#9B1C2E] hover:bg-[#7A1322] text-white transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Upload Student Papers (.docx / .pdf)
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Column 2: Center Paper Viewer */}
            <PaperViewer
              student={selectedStudent}
              config={config}
              onSetManualSplit={handleSetManualSplit}
            />

            {/* Column 3: Right Tabbed Inspector */}
            <aside className="w-[460px] xl:w-[500px] shrink-0 border-l border-[#E3E0D7] bg-white flex flex-col h-full overflow-hidden">
              {/* Inspector Tabs */}
              <nav
                className="shrink-0 grid grid-cols-4 border-b border-[#E3E0D7] bg-[#FAF9F6]"
                aria-label="Grading inspector tabs"
              >
                {INSPECTOR_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`tab-${tab.id}`}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[10.5px] font-semibold border-b-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'border-[#9B1C2E] text-[#9B1C2E] bg-white'
                          : 'border-transparent text-[#707884] hover:text-[#1C1F24] hover:bg-[#F3F1EB]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="truncate max-w-full">{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto workbench-scroll p-4">
                {activeTab === 'report' && (
                  <GradingReportTab
                    student={selectedStudent}
                    config={config}
                    isGradingGemini={geminiLoadingId === selectedStudent.id}
                    geminiError={geminiErrorByStudent[selectedStudent.id] || ''}
                    onRunGemini={handleRunGemini}
                    onUpdatePointOverride={handleUpdatePointOverride}
                    onResetOverrides={handleResetOverrides}
                    verifyingProgress={verifyingByStudent[selectedStudent.id] || null}
                    onAddRowDeduction={handleAddRowDeduction}
                    onRemoveRowDeduction={handleRemoveRowDeduction}
                    onExportMarkdown={handleExportStudentMarkdown}
                    onOpenSettings={() => setShowSettings(true)}
                  />
                )}

                {activeTab === 'sources' && (
                  <SourceVerifierTab
                    student={selectedStudent}
                    config={config}
                    verifyingProgress={verifyingByStudent[selectedStudent.id] || null}
                    onVerifyAll={handleVerifyAllSources}
                    onVerifySingle={handleVerifySingleSource}
                  />
                )}

                {activeTab === 'pechenik' && (
                  <PechenikCitationsTab student={selectedStudent} />
                )}

                {activeTab === 'forensics' && (
                  <ForensicsSignalsTab student={selectedStudent} />
                )}
              </div>
            </aside>
          </>
        )}
      </main>

      {showSettings && (
        <SettingsModal
          config={config}
          onSave={handleSaveConfig}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showRubric && <RubricModal onClose={() => setShowRubric(false)} />}
    </div>
  );
}
