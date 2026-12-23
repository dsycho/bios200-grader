/**
 * Client-side document parser for .docx (mammoth + jszip XML inspection)
 * and .pdf (pdfjs-dist with Vite worker).
 *
 * Pure XML helpers are exported for deterministic testing without DOM/browser APIs.
 */

function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function matchTag(xml, tagName) {
  if (!xml) return null;
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : null;
}

export function parseDocxAppXml(appXml) {
  const totalTimeRaw = matchTag(appXml, 'TotalTime');
  const totalTime = totalTimeRaw !== null && totalTimeRaw !== '' ? Number(totalTimeRaw) : null;
  const wordsRaw = matchTag(appXml, 'Words');
  const pagesRaw = matchTag(appXml, 'Pages');
  return {
    totalTimeMinutes: Number.isFinite(totalTime) ? totalTime : null,
    application: matchTag(appXml, 'Application'),
    appVersion: matchTag(appXml, 'AppVersion'),
    reportedWords: wordsRaw ? Number(wordsRaw) : null,
    reportedPages: pagesRaw ? Number(pagesRaw) : null,
  };
}

export function parseDocxCoreXml(coreXml) {
  const revRaw = matchTag(coreXml, 'revision');
  const revision = revRaw !== null && revRaw !== '' ? Number(revRaw) : null;
  return {
    creator: matchTag(coreXml, 'creator'),
    lastModifiedBy: matchTag(coreXml, 'lastModifiedBy'),
    revision: Number.isFinite(revision) ? revision : null,
    created: matchTag(coreXml, 'created'),
    modified: matchTag(coreXml, 'modified'),
    title: matchTag(coreXml, 'title'),
  };
}

/**
 * Inspects word/document.xml paragraphs for:
 * - paragraph text
 * - hanging indent (w:ind w:hanging="720" or w:firstLine="-720")
 * - highlight / shading color (for Primary vs. Review article highlighting)
 * - italicized text runs (w:rPr containing <w:i/> or <w:i w:val="1|true"/>)
 */
export function parseDocxDocumentXml(documentXml) {
  if (!documentXml) return [];
  const paragraphs = [];
  const pRegex = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g;
  let pMatch;

  while ((pMatch = pRegex.exec(documentXml)) !== null) {
    const pBody = pMatch[1];

    // Check hanging indent in paragraph properties
    let hasHangingIndent = false;
    const indMatch = pBody.match(/<w:ind\b([^>]*)\/?>/);
    if (indMatch) {
      const attrs = indMatch[1];
      const hangingAttr = attrs.match(/w:hanging="(\d+)"/);
      const firstLineAttr = attrs.match(/w:firstLine="(-\d+)"/);
      if ((hangingAttr && Number(hangingAttr[1]) > 0) || (firstLineAttr && Number(firstLineAttr[1]) < 0)) {
        hasHangingIndent = true;
      }
    }

    // Check paragraph-level shading
    let highlightColor = null;
    const pPrBody = (pBody.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/) || [])[1] || '';
    const pShd = pPrBody.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, '').match(/<w:shd\b[^>]*w:fill="([^"]+)"/);
    if (pShd && pShd[1] && pShd[1].toLowerCase() !== 'auto' && pShd[1].toLowerCase() !== 'ffffff') {
      highlightColor = pShd[1];
    }

    // Extract runs with italic and highlight flags
    const runs = [];
    const rRegex = /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g;
    let rMatch;
    while ((rMatch = rRegex.exec(pBody)) !== null) {
      const rBody = rMatch[1];
      const rPrMatch = rBody.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
      const rPr = rPrMatch ? rPrMatch[1] : '';

      // Detect active italic tag (not w:val="0" or "false")
      const italicMatch = rPr.match(/<w:i(?:\s+w:val="([^"]*)")?\s*\/?>/);
      const isItalic = Boolean(
        italicMatch &&
          italicMatch[1] !== '0' &&
          italicMatch[1] !== 'false',
      );

      const boldMatch = rPr.match(/<w:b(?:\s+w:val="([^"]*)")?\s*\/>/);
      const isBold = Boolean(boldMatch && boldMatch[1] !== '0' && boldMatch[1] !== 'false');

      const hlMatch = rPr.match(/<w:highlight\b[^>]*w:val="([^"]+)"/);
      const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill="([^"]+)"/);
      let runColor = null;
      if (hlMatch && hlMatch[1] && hlMatch[1] !== 'none') runColor = hlMatch[1];
      else if (shdMatch && shdMatch[1] && !/^(?:auto|ffffff)$/i.test(shdMatch[1])) runColor = shdMatch[1];

      const tRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
      let tMatch;
      let runText = '';
      while ((tMatch = tRegex.exec(rBody)) !== null) {
        runText += decodeXmlEntities(tMatch[1]);
      }

      if (runText.length > 0) {
        runs.push({ text: runText, italic: isItalic, bold: isBold, color: runColor });
      }
    }

    // The colour behind the most characters wins over paragraph shading
    const colorChars = {};
    for (const r of runs) if (r.color) colorChars[r.color] = (colorChars[r.color] || 0) + r.text.replace(/\s/g, '').length;
    const runHighlight = Object.entries(colorChars).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (runHighlight) highlightColor = runHighlight;

    const fullText = runs.map((r) => r.text).join('');
    if (fullText.trim().length > 0) {
      const italicSpans = [];
      let cursor = 0;
      for (const r of runs) {
        if (r.italic && r.text.trim()) {
          italicSpans.push({
            text: r.text.trim(),
            start: cursor,
            end: cursor + r.text.length,
          });
        }
        cursor += r.text.length;
      }

      // Heading = Word heading/title style, or a short line set entirely in bold, without sentence punctuation
      const pStyle = (pBody.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/) || [])[1] || '';
      const textRuns = runs.filter((r) => r.text.trim());
      const trimmedText = fullText.trim();
      const isHeading =
        trimmedText.length <= 220 &&
        !/[.!?]$/.test(trimmedText) &&
        (/^(?:heading|title|subtitle)/i.test(pStyle) || (textRuns.length > 0 && textRuns.every((r) => r.bold)));

      paragraphs.push({
        text: fullText,
        hasHangingIndent,
        highlightColor,
        italicSpans,
        isHeading,
      });
    }
  }

  return paragraphs;
}

export function detectStudentName(text, fileName = '') {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 14);

  // Explicit label patterns in header
  for (const line of lines) {
    const labeled = line.match(/^(?:student(?:\s+name)?|name|author|writer|submitted\s+by|by)\s*[:\-]\s*([A-Z][A-Za-z'’-]+(?:\s+[A-Z]\.?)?(?:\s+[A-Z][A-Za-z'’-]+){1,2})$/i);
    if (labeled) return labeled[1].trim();
  }

  // Standalone 2–3 word proper name near the top (before Abstract/Introduction)
  const stopWords = /^(abstract|introduction|bios\s*200|biola|university|review|paper|literature|biology|department|professor|dr\.|date|spring|fall|summer|winter|table|section)/i;
  for (const line of lines) {
    if (stopWords.test(line)) continue;
    if (/^[A-Z][a-z'’-]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z'’-]+$/.test(line) && line.length <= 42) {
      return line;
    }
  }

  // Fallback to cleaned filename
  if (fileName) {
    const base = fileName
      .replace(/\.(docx|pdf|txt)$/i, '')
      .replace(/BIOS\s*200|SWS|Review[_\s-]*Paper|Final|Draft|Submission|v\d+/gi, ' ')
      .replace(/[_\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (base.length >= 2) {
      return base
        .split(' ')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
    }
  }

  return 'Unnamed Student';
}

export function detectPaperTitle(text, studentName = '') {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);

  const ignoreLine = (line) => {
    if (!line || line.length < 18 || line.length > 220) return true;
    if (studentName && line.toLowerCase().includes(studentName.toLowerCase())) return true;
    if (/^(?:student|name|author|writer|professor|dr\.|bios\s*200|biola|university|abstract|introduction|date|word\s+count|\d{1,2}\s+[a-z]+\s+\d{4}|[a-z]+\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i.test(line)) {
      return true;
    }
    if (line.endsWith('.') && line.split(/\s+/).length > 22) return true;
    return false;
  };

  for (const line of lines) {
    if (/^abstract\b/i.test(line)) break;
    if (!ignoreLine(line)) return line;
  }
  return 'Untitled Review Paper';
}

export async function parseDocxFile(file) {
  const [{ default: mammoth }, { default: JSZip }] = await Promise.all([
    import('mammoth'),
    import('jszip'),
  ]);

  const arrayBuffer = await file.arrayBuffer();
  const [rawResult, zip] = await Promise.all([
    mammoth.extractRawText({ arrayBuffer }),
    JSZip.loadAsync(arrayBuffer),
  ]);

  const appXml = zip.file('docProps/app.xml') ? await zip.file('docProps/app.xml').async('string') : '';
  const coreXml = zip.file('docProps/core.xml') ? await zip.file('docProps/core.xml').async('string') : '';
  const docXml = zip.file('word/document.xml') ? await zip.file('word/document.xml').async('string') : '';

  const appMeta = parseDocxAppXml(appXml);
  const coreMeta = parseDocxCoreXml(coreXml);
  const xmlParagraphs = parseDocxDocumentXml(docXml);

  // Prefer XML paragraphs when populated so we keep 1:1 alignment with hanging indents & italics
  const text = xmlParagraphs.length > 0
    ? xmlParagraphs.map((p) => p.text).join('\n\n')
    : (rawResult.value || '');

  const studentName = detectStudentName(text, file.name);
  const paperTitle = coreMeta.title || detectPaperTitle(text, studentName);

  return {
    fileName: file.name,
    fileType: 'docx',
    studentName,
    paperTitle,
    rawText: text,
    paragraphMeta: xmlParagraphs,
    metadata: {
      fileType: 'docx',
      totalTimeMinutes: appMeta.totalTimeMinutes,
      revision: coreMeta.revision,
      creator: coreMeta.creator,
      lastModifiedBy: coreMeta.lastModifiedBy,
      created: coreMeta.created,
      modified: coreMeta.modified,
      application: appMeta.application,
      hasXmlInspection: xmlParagraphs.length > 0,
    },
  };
}

function parsePdfDate(pdfDateStr) {
  if (!pdfDateStr || typeof pdfDateStr !== 'string') return null;
  const cleaned = pdfDateStr.replace(/^D:/, '');
  const m = cleaned.match(/^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return pdfDateStr;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00'] = m;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
}

const PDF_HEADING_REGEX =
  /^(?:\d+\.?\s*)?(?:abstract|introduction|theme\s*[12]|body|discussion|conclusion|conclusions|faith\s*(?:&|and)\s*science|faith\s+integration|biblical\s+integration|integration|bibliography|literature\s+cited|references|works\s+cited|primary\s+research|review\s+articles)\b/i;
const PDF_BIB_HEADING_REGEX =
  /^(?:\d+\.?\s*)?(?:bibliography|literature\s+cited|references|works\s+cited|cited\s+literature|reference\s+list)\s*:?$/i;
const PDF_REF_START_REGEX = /^[A-Z][A-Za-z'’-]+,\s+(?:[A-Z]\.|[A-Z]{2,3}\.)/;

/**
 * Collects the colored filled rectangles a PDF page paints (text highlights from Google Docs or Word),
 * in page coordinates: [{ color: 'rrggbb', x0, x1, y0, y1 }].
 * White, black, and grey fills are ignored, as are rules and boxes that are not line-sized.
 */
export function extractPdfFillRects(opList, OPS) {
  const rects = [];
  if (!opList?.fnArray || !OPS) return rects;
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const toHex = (args) => {
    if (typeof args?.[0] === 'string') return args[0].replace(/^#/, '').toLowerCase();
    const rgb = Array.from(args || []).slice(0, 3).map((v) => Math.round(Number(v)));
    if (rgb.length < 3 || rgb.some((v) => Number.isNaN(v))) return null;
    return rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const isHighlightColor = (hex) => {
    if (!hex || hex.length !== 6) return false;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    if (Math.min(r, g, b) >= 240 || Math.max(r, g, b) <= 40) return false;
    return Math.max(r, g, b) - Math.min(r, g, b) >= 24; // grey shading is not a highlight
  };

  let ctm = [1, 0, 0, 1, 0, 0];
  let fill = null;
  const stack = [];
  let pending = [];
  const pathOps = { [OPS.moveTo]: 2, [OPS.lineTo]: 2, [OPS.curveTo]: 6, [OPS.curveTo2]: 4, [OPS.curveTo3]: 4, [OPS.closePath]: 0 };

  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];
    if (fn === OPS.save) {
      stack.push({ ctm, fill });
    } else if (fn === OPS.restore) {
      const s = stack.pop();
      if (s) ({ ctm, fill } = s);
    } else if (fn === OPS.transform) {
      ctm = mul(ctm, args);
    } else if (fn === OPS.setFillRGBColor) {
      fill = toHex(args);
    } else if (fn === OPS.setFillGray || fn === OPS.setFillCMYKColor || fn === OPS.setFillColorN) {
      fill = null;
    } else if (fn === OPS.constructPath) {
      // pdf.js 4.x: [subOps, coords, minMax]
      const [subOps, coords] = args || [];
      pending = [];
      if (!Array.isArray(subOps) || !coords) continue;
      let k = 0;
      for (const op of subOps) {
        if (op === OPS.rectangle) {
          const [x, y, w, h] = [coords[k], coords[k + 1], coords[k + 2], coords[k + 3]];
          k += 4;
          const corners = [apply(ctm, x, y), apply(ctm, x + w, y), apply(ctm, x, y + h), apply(ctm, x + w, y + h)];
          const xs = corners.map((c) => c[0]);
          const ys = corners.map((c) => c[1]);
          pending.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
        } else {
          k += pathOps[op] ?? 0;
        }
      }
    } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke) {
      if (isHighlightColor(fill)) {
        for (const r of pending) {
          const h = r.y1 - r.y0;
          if (h >= 4 && h <= 40 && r.x1 - r.x0 >= 8) rects.push({ color: fill, ...r });
        }
      }
      pending = [];
    } else if (fn === OPS.endPath || fn === OPS.stroke || fn === OPS.closeStroke) {
      pending = [];
    }
  }
  return rects;
}

// The highlight color behind a text line, if a filled rectangle covers its baseline and most of its width.
function pdfLineHighlightColor(line, fills = []) {
  const width = Math.max(1, line.right - line.x);
  let best = null;
  let bestOverlap = 0;
  for (const r of fills) {
    if (line.y < r.y0 - 2 || line.y > r.y1 + 2) continue;
    const overlap = Math.min(line.right, r.x1) - Math.max(line.x, r.x0);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = r.color;
    }
  }
  return best && bestOverlap >= width * 0.3 ? best : null;
}

/**
 * Groups pdf.js text items into visual lines, keeping each line's left edge, right edge,
 * and how many characters each font carries (used to tell bold/italic headings from body text).
 */
export function groupPdfTextItemsIntoLines(items = []) {
  const lines = [];
  let cur = null;
  let lastY = null;

  const pushCur = () => {
    if (cur && cur.text.trim()) {
      lines.push({
        text: cur.text.trim(),
        x: Math.round(cur.x ?? 0),
        right: Math.round(cur.right),
        y: cur.y,
        fonts: cur.fonts,
      });
    }
    cur = null;
  };

  for (const item of items) {
    if (!('str' in item)) continue;
    const str = item.str;
    if (!str && !item.hasEOL) continue;
    const x = item.transform ? item.transform[4] : 0;
    const y = item.transform ? Math.round(item.transform[5]) : lastY;

    if (cur && lastY !== null && y !== null && Math.abs(y - lastY) > 4) pushCur();
    if (!cur) cur = { text: '', x: null, right: 0, y: y ?? 0, fonts: {} };

    if (str) {
      cur.text += (cur.text && !cur.text.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
      if (str.trim()) {
        if (cur.x === null || x < cur.x) cur.x = x;
        cur.right = Math.max(cur.right, x + (item.width || 0));
        const chars = str.replace(/\s/g, '').length;
        cur.fonts[item.fontName] = (cur.fonts[item.fontName] || 0) + chars;
      }
    }

    if (item.hasEOL) {
      pushCur();
      lastY = null;
    } else {
      lastY = y;
    }
  }
  pushCur();
  return lines;
}

/**
 * Rebuilds paragraphs from pdf.js text content (pages = [{ items }]).
 * Besides indents and spacing, it uses two layout cues so that front matter and headings
 * are not glued onto body paragraphs:
 *  - a line set entirely in a non-body font (bold/italic heading) becomes its own heading paragraph,
 *    with wrapped heading lines kept together;
 *  - a short line (student name, instructor, course, date) ends its paragraph.
 */
export function buildPdfParagraphs(pages = []) {
  const pageLines = pages.map((p) =>
    groupPdfTextItemsIntoLines(p.items || []).map((l) => ({ ...l, highlightColor: pdfLineHighlightColor(l, p.fills) })),
  );

  // The body font is whichever font carries the most characters in the document.
  const fontTotals = {};
  for (const lines of pageLines) {
    for (const l of lines) {
      for (const [font, n] of Object.entries(l.fonts)) fontTotals[font] = (fontTotals[font] || 0) + n;
    }
  }
  const bodyFont = Object.entries(fontTotals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const pageParagraphs = [];
  let inBibliography = false;
  let indentedParagraphStarts = 0;

  pageLines.forEach((rawLines, pageIdx) => {
    // Strip standalone page numbers (e.g., "1", "12") at top/bottom of page
    const lines = rawLines.filter((l, idx) => {
      if (/^\d{1,3}$/.test(l.text) && (idx === 0 || idx === rawLines.length - 1)) return false;
      return true;
    });
    if (lines.length === 0) return;

    // Adaptive baseline line gap (handles single-, 1.5-, and double-spaced PDFs)
    const gaps = [];
    for (let i = 1; i < lines.length; i += 1) {
      const g = Math.abs(lines[i - 1].y - lines[i].y);
      if (g > 4 && g < 80) gaps.push(g);
    }
    gaps.sort((a, b) => a - b);
    const medianGap = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : 14;

    // Left margin (10th percentile X) and right edge of the text column (90th percentile of long lines)
    const xs = lines.map((l) => l.x).sort((a, b) => a - b);
    const leftMargin = xs.length > 0 ? xs[Math.floor(xs.length * 0.1)] : 72;
    const rights = lines.filter((l) => l.text.length > 40).map((l) => l.right).sort((a, b) => a - b);
    const rightEdge = rights.length > 0 ? rights[Math.floor(rights.length * 0.9)] : leftMargin + 468;
    const colWidth = Math.max(100, rightEdge - leftMargin);
    const isShortLine = (l) => l.right < leftMargin + colWidth * 0.6;
    const isWideLine = (l) => l.right >= leftMargin + colWidth * 0.8;

    const isHeadingLine = (t) =>
      t.length <= 110 && !t.endsWith('.') && /^(?:\d+\.?\s*)?[A-Z]/.test(t) && !/[.!?]\s+[A-Z]/.test(t) && PDF_HEADING_REGEX.test(t);
    const fontKey = (l) => Object.keys(l.fonts).sort().join('|');
    // Set entirely in a non-body font; a heading's first line must also start with a capital or number
    const isStyledLine = (l, isContinuation = false) => {
      if (!bodyFont || inBibliography) return false;
      const fonts = Object.keys(l.fonts);
      return (
        fonts.length > 0 &&
        !fonts.includes(bodyFont) &&
        (isContinuation || /^[A-Z0-9]/.test(l.text)) &&
        /[A-Za-z]{2}/.test(l.text) &&
        !/^https?:\/\//i.test(l.text)
      );
    };
    const isRefStartLine = (l) =>
      /^[A-Z][A-Za-z'’-]+,\s+(?:[A-Z]\.(?:[A-Z]\.)?|[A-Z]{2,3}\.)/.test(l.text) &&
      (l.x <= leftMargin + 12 ||
        (inBibliography && bufFirstX !== null && Math.abs(l.x - bufFirstX) <= 12 &&
          /\b(?:19|20)\d{2}\b/.test(bufText) && /(?:doi\.org\/\S+|https?:\/\/\S+|\.)$/.test(bufText.trim())));

    let bufText = '';
    let bufFirstX = null;
    let bufHasHangingIndent = false;
    let bufLines = 0;
    let bufFlush = true;
    let bufColors = {};
    let prevLine = null;
    // Characters per highlight color in the buffered paragraph; the most used color wins
    const addLineColor = (l) => {
      if (l.highlightColor) bufColors[l.highlightColor] = (bufColors[l.highlightColor] || 0) + l.text.length;
    };

    const flushBuf = () => {
      if (bufText.trim()) {
        // A bibliography entry whose wrapped lines all start where its first line does has no hanging indent
        const noHanging = inBibliography && bufLines >= 2 && bufFlush && PDF_REF_START_REGEX.test(bufText.trim());
        pageParagraphs.push({
          text: bufText.trim(),
          hasHangingIndent: bufHasHangingIndent ? true : noHanging ? false : null,
          highlightColor: Object.entries(bufColors).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
          italicSpans: null,
          isHeading: false,
          firstX: bufFirstX,
          leftMargin,
          page: pageIdx,
        });
      }
      bufText = '';
      bufFirstX = null;
      bufHasHangingIndent = false;
      bufLines = 0;
      bufFlush = true;
      bufColors = {};
    };
    const pushHeading = (text, x) => {
      flushBuf();
      pageParagraphs.push({
        text,
        hasHangingIndent: null,
        highlightColor: null,
        italicSpans: null,
        isHeading: true,
        firstX: x,
        leftMargin,
        page: pageIdx,
      });
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (isHeadingLine(line.text)) {
        pushHeading(line.text, line.x);
        if (PDF_BIB_HEADING_REGEX.test(line.text)) inBibliography = true;
        prevLine = line;
        i += 1;
        continue;
      }

      // Bold/italic heading lines: gather wrapped continuation lines in the same font
      if (isStyledLine(line)) {
        let j = i + 1;
        let headingText = line.text;
        while (
          j < lines.length &&
          isStyledLine(lines[j], true) &&
          fontKey(lines[j]) === fontKey(lines[j - 1]) &&
          isWideLine(lines[j - 1]) &&
          !isHeadingLine(lines[j].text)
        ) {
          headingText = `${headingText} ${lines[j].text}`;
          j += 1;
        }
        // A styled block ending in sentence punctuation is emphasized prose (e.g. an italic verse), not a heading
        if (headingText.length <= 220 && !/[.!?;,]$/.test(headingText)) {
          pushHeading(headingText, line.x);
          prevLine = lines[j - 1];
          i = j;
          continue;
        }
      }

      // A heading with no bold font to go by (text read from a page picture, or a plain-text heading):
      // 1–3 flush-left lines after a finished sentence, in Title Case with no end punctuation, followed by an
      // indented paragraph
      if (!inBibliography && line.x <= leftMargin + 12 && (!bufText || /[.!?"”)]$/.test(bufText.trim()))) {
        let j = i;
        let headingText = '';
        while (j < lines.length && j - i < 3 && lines[j].x <= leftMargin + 12) {
          headingText = headingText ? `${headingText} ${lines[j].text}` : lines[j].text;
          j += 1;
          if (!isWideLine(lines[j - 1])) break;
        }
        const next = lines[j];
        if (next && next.x > leftMargin + 18 && isTitleCaseHeading(headingText)) {
          pushHeading(headingText, line.x);
          prevLine = lines[j - 1];
          i = j;
          continue;
        }
      }

      const gap = prevLine !== null ? Math.abs(prevLine.y - line.y) : 0;
      const isExtraVerticalGap = prevLine !== null && gap > Math.max(medianGap * 1.38, medianGap + 8);
      const isFirstLineIndented = line.x > leftMargin + 18;
      const isContinuationHanging =
        bufFirstX !== null && bufFirstX <= leftMargin + 12 && line.x > bufFirstX + 14;
      const startsNewRef = Boolean(bufText) && isRefStartLine(line);

      // In normal body prose, a first-line indent after a sentence-ending line begins a new paragraph.
      // In bibliography entries, continuation lines are indented (hanging indent) and must stay attached.
      const prevLooksLikeRef = bufFirstX !== null && PDF_REF_START_REGEX.test(bufText);
      const startsIndentedBodyPara =
        Boolean(bufText) &&
        !prevLooksLikeRef &&
        isFirstLineIndented &&
        /[.!?)"”]$/.test(bufText.trim());

      // A short line on its own row (name, instructor, course, date) is not wrapped prose: end the paragraph.
      const followsShortLine =
        Boolean(bufText) &&
        !prevLooksLikeRef &&
        prevLine !== null &&
        gap >= medianGap * 0.6 &&
        isShortLine(prevLine);

      if (startsIndentedBodyPara) indentedParagraphStarts += 1;

      // A line left of where the current bibliography entry starts cannot continue it (e.g. a list after the entries)
      const outdentedInBib = inBibliography && Boolean(bufText) && bufFirstX !== null && line.x < bufFirstX - 12;
      // A single unpunctuated line followed by an indented line is a subheading over a new paragraph
      const endsHeadingLine =
        Boolean(bufText) && !inBibliography && bufLines === 1 && isFirstLineIndented && !/[.!?:;,)"”]$/.test(bufText.trim()) && bufText.length <= 110;

      if (startsNewRef || isExtraVerticalGap || startsIndentedBodyPara || followsShortLine || outdentedInBib || endsHeadingLine) {
        flushBuf();
        bufText = line.text;
        bufFirstX = line.x;
      } else if (!bufText) {
        bufText = line.text;
        bufFirstX = line.x;
      } else {
        if (isContinuationHanging) {
          bufHasHangingIndent = true;
        }
        if (Math.abs(line.x - bufFirstX) > 6) bufFlush = false;
        bufText = `${bufText} ${line.text}`;
      }
      bufLines += 1;
      addLineColor(line);
      prevLine = line;
      i += 1;
    }
    flushBuf();
  });

  // Merge paragraphs split across page boundaries when clearly continuing the same sentence or reference
  const usesFirstLineIndent = indentedParagraphStarts >= 3;
  const mergedParagraphs = [];
  let prevPage = null;
  for (const para of pageParagraphs) {
    const prev = mergedParagraphs[mergedParagraphs.length - 1];
    // On the same page, only rejoin real prose; short front-matter lines ("BIOS 200", a date) stay separate
    const startsNewPage = para.page !== prevPage;
    const mayJoinSentence = prev && (startsNewPage || prev.text.length > 80);
    prevPage = para.page;
    const isPrevRef = prev && PDF_REF_START_REGEX.test(prev.text);
    const isCurrRefStart = PDF_REF_START_REGEX.test(para.text);
    const isCurrHeading = para.isHeading || (para.text.length <= 110 && PDF_HEADING_REGEX.test(para.text));

    const continuesSentence =
      mayJoinSentence &&
      !prev.isHeading &&
      !isCurrHeading &&
      !isCurrRefStart &&
      !isPrevRef &&
      !/[.!?:"”]$/.test(prev.text.trim()) &&
      /^[a-z0-9(\[]/.test(para.text.trim());

    const continuesRefAcrossPage =
      prev &&
      isPrevRef &&
      !isCurrRefStart &&
      !isCurrHeading &&
      para.firstX > (para.leftMargin ?? 72) + 14;

    // In papers that indent new paragraphs, an unindented first line on a new page continues the last paragraph
    const continuesIndentedProseAcrossPage =
      usesFirstLineIndent &&
      prev &&
      startsNewPage &&
      !prev.isHeading &&
      !isCurrHeading &&
      !isPrevRef &&
      !isCurrRefStart &&
      prev.text.length > 80 &&
      para.firstX <= (para.leftMargin ?? 72) + 12;

    if (continuesSentence || continuesRefAcrossPage || continuesIndentedProseAcrossPage) {
      prev.text = `${prev.text} ${para.text}`;
      if (continuesRefAcrossPage) prev.hasHangingIndent = true;
      if (!prev.highlightColor) prev.highlightColor = para.highlightColor;
    } else {
      mergedParagraphs.push({
        text: para.text,
        hasHangingIndent: para.hasHangingIndent,
        highlightColor: para.highlightColor ?? null,
        italicSpans: null,
        isHeading: Boolean(para.isHeading),
      });
    }
  }

  return mergedParagraphs;
}

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of', 'on', 'to', 'up',
  'via', 'with', 'from', 'into', 'onto', 'over', 'than', 'that', 'vs', 'its', 'their', 'is', 'are', 'be',
]);

/** True for a heading-like phrase: capitalized words, no sentence end, no citation. */
export function isTitleCaseHeading(text) {
  const t = String(text || '').trim();
  if (t.length < 8 || t.length > 220 || /[.!?:;,]$/.test(t) || !/^[A-Z0-9]/.test(t)) return false;
  if (/[.!?]\s+[A-Z]/.test(t) || /\((?:[^)]*\b(?:19|20)\d{2})/.test(t)) return false;
  const words = t.split(/\s+/).map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')).filter(Boolean);
  const content = words.filter((w) => !MINOR_TITLE_WORDS.has(w.toLowerCase()));
  if (words.length < 2 || content.length < 2) return false;
  const capitalized = content.filter((w) => /^[A-Z0-9]/.test(w)).length;
  return capitalized / content.length >= 0.75;
}

// Letters OCR confuses with each other ("Rnoore" for "Moore", "Chnist" for "Christ") map to one shape
const ocrShape = (s) =>
  s
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/cl/g, 'd')
    .replace(/[il1tf|!]/g, 'l')
    .replace(/[ec]/g, 'c')
    .replace(/[o0]/g, 'o')
    .replace(/[nr]/g, 'n');

/**
 * In text read by OCR, an author name in the paper that differs from a bibliography surname only by letters OCR
 * confuses is the same name misread: restore the bibliography's spelling so it is not graded as a misspelling.
 * Changes `paragraphs` in place; returns the number of names repaired.
 */
export function repairOcrCitationNames(paragraphs = []) {
  const bibStart = paragraphs.findIndex((p) => p.isHeading && PDF_BIB_HEADING_REGEX.test(p.text.trim()));
  if (bibStart < 0) return 0;
  const surnames = new Map();
  for (const p of paragraphs.slice(bibStart + 1)) {
    for (const m of p.text.matchAll(/(?:^|,\s+(?:and\s+)?)([A-Z][A-Za-z'’-]{2,}),\s+(?:[A-Z]\.)/g)) {
      const shape = ocrShape(m[1]);
      if (!surnames.has(shape)) surnames.set(shape, m[1]);
    }
  }
  let repaired = 0;
  for (const p of paragraphs.slice(0, bibStart)) {
    p.text = p.text.replace(/\b([A-Z][A-Za-z'’-]{2,})(?=\s+(?:et\s*al|and\s+[A-Z]|\(|,?\s*(?:19|20)\d{2}))/g, (word) => {
      const known = surnames.get(ocrShape(word));
      if (!known || known === word) return word;
      repaired += 1;
      return known;
    });
  }
  return repaired;
}

const IMAGE_PAINT_OPS = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageXObjectRepeat', 'paintJpegXObject'];

/** True if a page's operator list paints a picture (a scanned page, or a page exported as an image). */
export function pageHasImage(opList, OPS) {
  const codes = new Set(IMAGE_PAINT_OPS.map((name) => OPS[name]).filter((code) => code !== undefined));
  return (opList?.fnArray || []).some((fn) => codes.has(fn));
}

/**
 * Decides which pages of a PDF hold the paper and which must be read from their pictures.
 * A Turnitin similarity report wraps the paper in a cover page (submission details) and an originality report
 * (similarity index, source list); both are left out. A page that is a picture with (almost) no text is read with OCR.
 * `pages` is [{ textChars, hasImage, text }]. Returns { isTurnitinReport, paperPages, picturePages } (0-based indexes).
 */
export function planPdfPages(pages = []) {
  const allText = pages.map((p) => p.text || '').join('\n');
  const isTurnitinReport = /\bSubmission ID:\s*\d/i.test(allText) && /ORIGINALITY REPORT|SIMILARITY INDEX/i.test(allText);
  let turnitinSimilarityPct = null;
  let paperPages = pages.map((_, i) => i);
  if (isTurnitinReport) {
    const pctMatch = allText.match(/(\d{1,3})\s*%\s*SIMILARITY\s+INDEX/i);
    if (pctMatch) turnitinSimilarityPct = parseInt(pctMatch[1], 10);
    const reportStart = pages.findIndex((p) => /ORIGINALITY REPORT/i.test(p.text || ''));
    paperPages = paperPages.filter(
      (i) => !/\bSubmission ID:\s*\d/i.test(pages[i].text || '') && (reportStart < 0 || i < reportStart),
    );
  }
  const picturePages = paperPages.filter((i) => pages[i].hasImage && pages[i].textChars < 200);
  return { isTurnitinReport, turnitinSimilarityPct, paperPages, picturePages };
}

/** The message for a PDF whose pages are pictures that could not be read. */
export function unreadablePdfMessage({ fileName, isTurnitinReport = false, reason = '' }) {
  const why = reason ? ` (${reason})` : '';
  if (isTurnitinReport) {
    return `"${fileName}" is a Turnitin similarity report whose pages could not be read${why}. Download the file the student originally submitted from Turnitin (usually a .docx) and upload that instead.`;
  }
  return `"${fileName}" has pages saved as pictures that could not be read${why}. Upload the original .docx, or a PDF saved directly from Word or Google Docs.`;
}

/**
 * Reads a PDF. Pages that are pictures (a Turnitin similarity report, a scan) are read with OCR in the browser;
 * `onProgress(message)` reports how far that has got.
 */
export async function parsePdfFile(file, { onProgress } = {}) {
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const arrayBuffer = await file.arrayBuffer();
  // Pictures come back as raw pixels rather than browser-made bitmaps, so OCR reads the same pixels in every browser
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer), isOffscreenCanvasSupported: false });
  const pdf = await loadingTask.promise;

  let pdfMetaInfo = {};
  try {
    const meta = await pdf.getMetadata();
    pdfMetaInfo = meta?.info || {};
  } catch {
    pdfMetaInfo = {};
  }

  const pages = [];
  const pageStats = [];
  const opLists = {};
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    // Highlight rectangles (used to read color-coded primary vs. review references)
    let fills = [];
    let hasImage = false;
    try {
      const opList = await page.getOperatorList();
      fills = extractPdfFillRects(opList, pdfjsLib.OPS);
      hasImage = pageHasImage(opList, pdfjsLib.OPS);
      if (hasImage) opLists[pageNum - 1] = opList;
    } catch {
      fills = [];
    }
    pages.push({ items: textContent.items, fills });
    const text = textContent.items.map((item) => item.str || '').join(' ');
    pageStats.push({ hasImage, text, textChars: text.replace(/\s+/g, '').length });
  }

  const { isTurnitinReport, turnitinSimilarityPct, paperPages, picturePages } = planPdfPages(pageStats);
  if (picturePages.length > 0) {
    let read;
    try {
      const { readPicturePages } = await import('./pageOcr.js');
      read = await readPicturePages(pdf, picturePages, pdfjsLib.OPS, {
        opLists,
        onPage: (done, total) => onProgress?.(`Reading "${file.name}" from page images: ${done} of ${total} pages`),
      });
    } catch (err) {
      throw new Error(unreadablePdfMessage({ fileName: file.name, isTurnitinReport, reason: err?.message || 'OCR failed' }));
    }
    for (const [index, page] of read) pages[index] = page;
  }

  const mergedParagraphs = buildPdfParagraphs(paperPages.map((i) => pages[i]));
  const readWords = mergedParagraphs.reduce((n, p) => n + p.text.split(/\s+/).filter(Boolean).length, 0);
  if (picturePages.length > 0 && readWords < 150) {
    throw new Error(unreadablePdfMessage({ fileName: file.name, isTurnitinReport, reason: 'almost no text was found' }));
  }
  let turnitinMatches = [];
  if (picturePages.length > 0) {
    repairOcrCitationNames(mergedParagraphs);
    const marked = paperPages.flatMap((i) => pages[i].turnitinWords || []);
    if (isTurnitinReport && marked.length > 0) {
      const { collectTurnitinMatches } = await import('./pageOcr.js');
      turnitinMatches = collectTurnitinMatches(marked);
    }
  }

  const rawText = mergedParagraphs.map((p) => p.text).join('\n\n');
  const studentName = detectStudentName(rawText, file.name);
  // Prefer the title written on the page: Google Docs stores the file name ("BIOS200 final paper") as the PDF Title.
  const detectedTitle = detectPaperTitle(rawText, studentName);
  const paperTitle =
    detectedTitle !== 'Untitled Review Paper' ? detectedTitle : pdfMetaInfo.Title || detectedTitle;

  return {
    fileName: file.name,
    fileType: 'pdf',
    studentName,
    paperTitle,
    rawText,
    paragraphMeta: mergedParagraphs,
    metadata: {
      fileType: 'pdf',
      // A Turnitin report's file details describe Turnitin's export, not the student's file
      creator: isTurnitinReport ? null : pdfMetaInfo.Creator || null,
      producer: isTurnitinReport ? null : pdfMetaInfo.Producer || null,
      author: isTurnitinReport ? null : pdfMetaInfo.Author || null,
      created: isTurnitinReport ? null : parsePdfDate(pdfMetaInfo.CreationDate),
      modified: isTurnitinReport ? null : parsePdfDate(pdfMetaInfo.ModDate),
      pageCount: paperPages.length,
      hasXmlInspection: false,
      isTurnitinReport,
      turnitinSimilarityPct, // Informational only — raw % never triggers a deduction
      // Each Turnitin match read from the report's highlights: { number, matchedWords, pieces: [{ text, matchedWords, spanWords }] }
      turnitinMatches,
      // 'ocr' when some pages were read from their pictures: spelling, punctuation and quote marks may be misread
      textSource: picturePages.length > 0 ? 'ocr' : 'text',
      ocrPageCount: picturePages.length,
    },
  };
}

export async function parseUploadedFile(file, options = {}) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx')) {
    return parseDocxFile(file);
  }
  if (lower.endsWith('.pdf')) {
    return parsePdfFile(file, options);
  }
  throw new Error(`Unsupported file type: "${file.name}". Please upload .docx or .pdf files.`);
}
