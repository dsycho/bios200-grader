# BIOS200 Review Paper Grader & Integrity Assistant — Architecture Plan

## Overview
A 100% client-side, privacy-first web application built with **React, Vite, and Tailwind CSS** for grading biology review papers (`.pdf` and `.docx`) against:
1. **BIOS200 SWS Review Paper Master Rubric (140 pts)**
2. **Review Paper Grading Guidelines**
3. **Biola University Pechenik Citation Style QuickGuide**

All document parsing, forensic inspection, Pechenik linting, citation cross-checking, and stylometry execute locally in the browser. Independent source verification queries the public **CrossRef** and **OpenAlex** REST APIs directly from the browser (rate-limited to 3 concurrent requests), and optional deep rubric grading + semantic accuracy analysis calls the **Google Gemini REST API** using a user-supplied API key stored solely in `localStorage`.

---

## Grading Philosophy & UX Design
- **Consistent, transparent deductions** focused on academic integrity, citation accuracy, strict Pechenik formatting, independent source verification, scientific accuracy, and assignment compliance—never penalizing minor writing imperfections or stylistic preferences.
- **Signals for Human Review** (`Low`, `Moderate`, `High Review Priority`) backed by concrete evidence rather than opaque AI percentages.
- **3-Column Editorial Workbench**:
  - **Left Sidebar**: Batch `.pdf`/`.docx` drag-and-drop queue, sample paper loader, editable student names, live word/source/verification/score badges, and batch CSV export.
  - **Center Paper Viewer**: High-legibility serif manuscript view with toggleable inline highlight layers (Scientific Direct Quotes, Permitted Biblical Quotes, In-Text Citations, Flagged Integrity/Accuracy Passages, AI/Faith Clichés, Hidden Chars/Markdown) and manual bibliography split override.
  - **Right Tabbed Inspector**:
    1. `Grading Report` — Required 7-part per-student output, inline editable rubric point overrides, "Run Full Rubric Grade (Gemini)", "Copy Student Feedback", and "Export Student Report (Markdown)".
    2. `Source Verifier` — Live CrossRef + OpenAlex verification with 5-tier classification, Submitted vs. Verified Record diffs, and retrieved abstracts.
    3. `Pechenik & Citations` — Strict Biola Pechenik in-text & bibliography error lists, biological naming checks, and bidirectional cross-check (Unused References & Orphan Citations).
    4. `Forensics & AI Signals` — `.docx`/`.pdf` metadata anomalies, hidden characters, burstiness sentence-length variance chart, academic & Faith/Science clichés, and oral verification questions.

---

## File Structure

```
bios200-grader/
├── PLAN.md
├── index.html
├── package.json
├── vite.config.js
├── src/
│   ├── main.jsx
│   ├── index.css                     # Tailwind CSS + editorial design tokens & typography
│   ├── App.jsx                       # Root state, localStorage persistence, 3-column workbench
│   ├── data/
│   │   ├── rubric.js                 # Complete 140-pt BIOS200 Master Rubric, grading scale & defaults
│   │   └── samplePapers.js           # 2 realistic BIOS200 drafts (strong vs. flawed/AI-patterned)
│   ├── utils/
│   │   ├── documentParser.js         # Client-side .docx (mammoth + jszip XML) & .pdf (pdfjs-dist) parser
│   │   ├── complianceAndForensics.js # Layer 1: bibliography splitter, word count, sections, quotes, forensics
│   │   ├── pechenikLinter.js         # Layer 2: strict Biola Pechenik linter, bio naming, bidirectional cross-check
│   │   ├── sourceVerifier.js         # Layer 3: rate-limited CrossRef + OpenAlex API verification & abstract fetcher
│   │   ├── stylometry.js             # Layer 4a: burstiness, paragraph uniformity, AI/Faith clichés, review priority
│   │   ├── geminiGrader.js           # Layer 4b: Gemini REST API structured JSON rubric grading & baseline scorer
│   │   └── exporters.js              # Per-student Markdown report & batch CSV gradebook exporters
│   └── components/
│       ├── HeaderBar.jsx             # App title, settings trigger, rubric reference, batch actions
│       ├── SettingsModal.jsx         # Configurable rules, primary-source toggle (4 vs 5), Gemini key & model
│       ├── StudentSidebar.jsx        # Drag-and-drop uploader, Load Samples, student queue, Export CSV
│       ├── PaperViewer.jsx           # Annotated manuscript viewer, highlight toggles, manual bib split override
│       ├── GradingReportTab.jsx      # 7-part required output, inline point overrides, Gemini trigger, exports
│       ├── SourceVerifierTab.jsx     # Live verification runner, 5-status badges, record diffs, abstract viewer
│       ├── PechenikCitationsTab.jsx  # In-text errors, ref errors, bio naming, unused/orphan cross-check
│       └── ForensicsSignalsTab.jsx   # Priority banner, file metadata, burstiness chart, clichés, oral questions
```
