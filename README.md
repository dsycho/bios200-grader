# BIOS200 Review Paper Grader & Integrity Assistant

A local, privacy-first web application built with **React, Vite, and Tailwind CSS** for grading biology review papers (`.pdf` and `.docx`) against the **BIOS200 SWS Review Paper Master Rubric (140 pts)**, the **Review Paper Grading Guidelines**, and the **Biola University Pechenik Citation Style QuickGuide**.

## Live App (GitHub Pages)
Once deployed, open directly in your browser at:
`https://dsycho.github.io/bios200-grader/`

> **Privacy-First Architecture:** All `.docx` and `.pdf` parsing, word-count splitting, direct quotation scanning, file forensics, Biola Pechenik linting, and stylometry execute **100% locally in your browser**. Student papers are never uploaded to a backend server. Your optional Gemini API key is stored solely in browser `localStorage`.

> **Turnitin reports and scanned PDFs:** When a PDF's pages are pictures (a Turnitin similarity report, a scan), the app reads them with Tesseract OCR in the browser. For Turnitin reports it skips the cover page and originality report and reads each page's own picture, beneath Turnitin's highlights and match numbers. The OCR engine and English data are served from this site (`ocr/`), so nothing is sent elsewhere; they are downloaded only when such a PDF is uploaded (about 7 MB, once). Papers read this way are marked **Read from page images**: italics and Word file details are not available, and spelling or punctuation findings may come from misread characters.

## Core Capabilities
1. **Configurable Rules & Preloaded 140-pt Master Rubric**: Min word count (`2000`), min peer-reviewed sources (`10`), recency window (`10` years), toggleable primary research minimum (`4` vs `5`), min review articles (`2`), and Gemini model selector (`gemini-helium`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-4-neon`).
2. **Layer 1 — Compliance, Direct Quotes & File Forensics**: Exact manuscript word count excluding bibliography (with manual split override), 6-section presence check, direct quotation scanner (flags scientific quotes while permitting Biblical quotations in Faith & Science), `.docx` XML metadata (`TotalTime`, `cp:revision`, timestamps, hanging indents, italics), `.pdf` metadata, hidden zero-width characters, and leftover markdown artifacts.
3. **Layer 2 — Strict Biola Pechenik Linter & Bidirectional Citation Cross-Check**: In-text and reference-list Pechenik rules, biological naming checks, Unused References, and Orphan In-Text Citations.
4. **Layer 3 — Independent Source Verification**: Live CrossRef + OpenAlex API verification (rate-limited to 3 concurrent requests), 5-tier classification (`Verified`, `Verified — Out of Date`, `Metadata Mismatch / Partially Fabricated`, `Confirmed Fabricated / Likely AI-Generated`, `Unverifiable`), and abstract retrieval.
5. **Layer 4 — Stylometry & Gemini Deep Rubric Grading**: Burstiness histogram, cliché scanner, objective `Low`/`Moderate`/`High Review Priority` signals (never a bare fake AI percentage), oral verification questions, inline editable rubric point overrides, per-student Markdown export, and batch CSV gradebook export.

## Run Locally
```bash
npm install
npm test
npm run dev
```
