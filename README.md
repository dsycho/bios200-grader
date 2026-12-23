# BIOS200 Review Paper Grader & Integrity Assistant

A local, privacy-first web application built with **React, Vite, and Tailwind CSS** for grading biology review papers (`.pdf` and `.docx`) against the **BIOS200 SWS Review Paper Master Rubric (140 pts)**, the **Review Paper Grading Guidelines**, and the **Biola University Pechenik Citation Style QuickGuide**.

## Live App (GitHub Pages)
Once deployed, open directly in your browser at:
`https://dsycho.github.io/bios200-grader/`

> **Privacy-First Architecture:** All `.docx` and `.pdf` parsing, word-count splitting, direct quotation scanning, file forensics, Biola Pechenik linting, and stylometry execute **100% locally in your browser**. Student papers are never uploaded to a backend server. Your optional Gemini API key is stored solely in browser `localStorage`.

> **Turnitin reports and scanned PDFs:** When a PDF's pages are pictures (a Turnitin similarity report, a scan), the app reads them with Tesseract OCR in the browser. For Turnitin reports it skips the cover page and originality report and reads each page's own picture, beneath Turnitin's highlights and match numbers. The OCR engine and English data are served from this site (`ocr/`), so nothing is sent elsewhere; they are downloaded only when such a PDF is uploaded (about 7 MB, once). Papers read this way are marked **Read from page images**: italics and Word file details are not available, and spelling or punctuation findings may come from misread characters.

## Core Capabilities
1. **Locked 140-Point Grading Standard Runtime Config (`src/data/gradingStandard.js` & `GRADING_STANDARD.md`)**: Centralizes deterministic caps, Turnitin 10-word floor originality thresholds, active deductions, and class-wide waivers imported directly by Layers 1–4 (not just prompt text). Configurable defaults: min word count (`2000`), min eligible peer-reviewed sources (`10`), recency window (`10` years, with borderline ~10-year grace), toggleable primary research minimum (`5` default / `4`), min review articles (`2`), and Gemini model selector (`gemini-helium`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-neon`).
2. **Layer 1 — Compliance, Direct Quotes, Originality & File Forensics**: Exact manuscript word count excluding bibliography (with manual split override), 6-section presence check, direct quotation scanner (flags scientific quotes at `-0.5` / `-1.0` flat / `-2.0` block while exempting Biblical quotes in Faith & Science), contextual 10-word-floor abstract overlap scanner, `.docx`/`.pdf` metadata, hidden zero-width characters, and leftover markdown artifacts.
3. **Layer 2 — Biola Pechenik Linter, Writing Consistency & Anti-Double-Counting Reconciliation**: Enforces required `"and"` before final author, waives consistent full multi-word journals and Primary/Review tagging (`0 pts` tips), routes hanging indents & alphabetization to Bibliography 6c (`3.0/6` Developing band), reconciles year mismatches (`-0.5` / `-1.0` flat in Body) and fuzzy author typos without cascading into unused/orphan/source-count penalties, and scans acronyms, `"prove"` paper-wide cap, binomial nomenclature, and duplicated paragraphs.
4. **Layer 3 — Independent Source Verification**: Live CrossRef + OpenAlex API verification (rate-limited to 3 concurrent requests), 5-tier classification (`Verified`, `Verified — Out of Date`, `Metadata Mismatch / Partially Fabricated`, `Confirmed Fabricated / Likely AI-Generated`, `Unverifiable`), borderline recency tracking, and abstract retrieval.
5. **Layer 4 — Stylometry, Gemini Deep Rubric Grading & Per-Section Canvas Feedback**: Burstiness histogram, objective `Low`/`Moderate`/`High Review Priority` signals (never a fake AI percentage), oral verification questions, inline editable rubric point overrides, Section Summary Table (`Possible`, `Earned`, `Deducted`, rationale), ready-to-paste **per-section Canvas feedback** separating point deductions from no-penalty coaching tips, Markdown export, and batch CSV gradebook export.

## Run Locally
```bash
npm install
npm test
npm run dev
```
