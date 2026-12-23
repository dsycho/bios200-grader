/**
 * Reads PDF pages that are pictures (a Turnitin similarity report, a scanned paper) with Tesseract OCR,
 * entirely in the browser. The OCR engine and its English data are served from this site (ocr/),
 * so the paper never leaves the computer.
 *
 * Turnitin draws its colored match highlights and numbered badges on top of each page picture, so the
 * picture itself is read directly (without Turnitin's marks). Each line read becomes a pdf.js-like text
 * item, and the student's own highlight color behind a line becomes a fill rectangle, so the normal PDF
 * paragraph builder and grader run unchanged.
 */

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const sat = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);

/** Sum of a 0/1 mask over the k×k box centred on each pixel (two sliding-window passes). */
function boxSum(mask, w, h, k) {
  const r = Math.floor(k / 2);
  const rows = new Uint16Array(w * h);
  for (let y = 0; y < h; y += 1) {
    let run = 0;
    for (let x = 0; x < w + r; x += 1) {
      if (x < w) run += mask[y * w + x];
      if (x - k >= 0) run -= mask[y * w + x - k];
      const cx = x - r;
      if (cx >= 0 && cx < w) rows[y * w + cx] = run;
    }
  }
  const out = new Uint16Array(w * h);
  for (let x = 0; x < w; x += 1) {
    let run = 0;
    for (let y = 0; y < h + r; y += 1) {
      if (y < h) run += rows[y * w + x];
      if (y - k >= 0) run -= rows[(y - k) * w + x];
      const cy = y - r;
      if (cy >= 0 && cy < h) out[cy * w + x] = run;
    }
  }
  return out;
}

/**
 * Separates the ink on a page picture from highlight colors and solid colored badges, so OCR sees black text
 * on white. `data` is RGBA. Returns { ink, highlighted }: 0/1 masks, one entry per pixel.
 *  - Badges (solid, strongly colored blocks thicker than any pen stroke) are dropped.
 *  - On a highlight, only dark pixels are ink; on white paper any visible mark is ink, so words printed
 *    in color (a "green = research" legend) are kept.
 */
export function cleanPageImage(data, width, height, { dpi = 260 } = {}) {
  const w = width;
  const h = height;
  const n = w * h;
  const L = new Uint8Array(n);
  const strong = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const l = lum(r, g, b);
    L[i] = l;
    strong[i] = sat(r, g, b) > 75 && l < 147 ? 1 : 0;
  }

  // 1. Badges: keep only blocks that fill a box wider than a bold stroke, then grow them a little
  const k = Math.max(5, Math.round(dpi / 29) | 1);
  const core = boxSum(strong, w, h, k);
  const coreMask = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) coreMask[i] = core[i] === k * k ? 1 : 0;
  const near = boxSum(coreMask, w, h, k + 8);
  const badge = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) badge[i] = near[i] > 0 ? 1 : 0;

  // 2. Highlights: rows above and below the words of a highlighted line are long runs of pure highlight color.
  //    Colored words never make such runs. Fill each column between nearby runs to cover the words themselves.
  const mid = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) mid[i] = !badge[i] && L[i] >= 125 && L[i] < 236 ? 1 : 0;
  // Distances follow the resolution: a highlighted line is about 0.2 inch tall
  const minRun = Math.round(dpi * 0.3);
  const seed = new Uint8Array(n);
  for (let y = 0; y < h; y += 1) {
    let x = 0;
    while (x < w) {
      if (!mid[y * w + x]) {
        x += 1;
        continue;
      }
      let e = x;
      while (e < w && mid[y * w + e]) e += 1;
      if (e - x >= minRun) seed.fill(1, y * w + x, y * w + e);
      x = e;
    }
  }
  const highlighted = new Uint8Array(n);
  const maxGap = Math.round(dpi * 0.24);
  for (let x = 0; x < w; x += 1) {
    let last = -1;
    for (let y = 0; y < h; y += 1) {
      // A badge sits on top of a highlight, so it anchors the fill too
      if (!seed[y * w + x] && !badge[y * w + x]) continue;
      if (last >= 0 && y - last <= maxGap) for (let j = last; j <= y; j += 1) highlighted[j * w + x] = 1;
      highlighted[y * w + x] = 1;
      last = y;
    }
  }
  // Descenders (p, g, y) break the run under a word, so a line's first letters can miss the fill: a stretch of
  // non-white pixels along a row that touches a highlight belongs to it
  for (let y = 0; y < h; y += 1) {
    let x = 0;
    while (x < w) {
      if (L[y * w + x] >= 236 && !badge[y * w + x]) {
        x += 1;
        continue;
      }
      let e = x;
      let touches = false;
      while (e < w && (L[y * w + e] < 236 || badge[y * w + e])) {
        if (highlighted[y * w + e]) touches = true;
        e += 1;
      }
      if (touches) highlighted.fill(1, y * w + x, y * w + e);
      x = e;
    }
  }
  // and close short gaps along each row
  const maxHGap = Math.round(dpi * 0.2);
  for (let y = 0; y < h; y += 1) {
    let last = -1;
    for (let x = 0; x < w; x += 1) {
      if (!highlighted[y * w + x]) continue;
      if (last >= 0 && x - last > 1 && x - last <= maxHGap) highlighted.fill(1, y * w + last, y * w + x);
      last = x;
    }
  }

  // 3. Ink. On a highlight, a pixel is ink when clearly darker than the highlight around it (the brightest
  //    highlighted pixel within a short stretch of the row), so thin strokes and link underlines survive.
  const radius = Math.max(8, Math.round(dpi / 10));
  // Background samples: highlight-colored pixels away from the faded edge where a highlight meets white paper
  const bgMask = new Uint8Array(n);
  const edge = Math.max(2, Math.round(dpi / 65));
  for (let y = 0; y < h; y += 1) {
    let x = 0;
    while (x < w) {
      const i = y * w + x;
      if (!(highlighted[i] && mid[i])) {
        x += 1;
        continue;
      }
      let e = x;
      while (e < w && highlighted[y * w + e] && mid[y * w + e]) e += 1;
      if (e - x > 2 * edge) bgMask.fill(1, y * w + x + edge, y * w + e - edge);
      x = e;
    }
  }
  const localBg = rowWindowMax(L, bgMask, w, h, radius);
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (badge[i]) continue;
    if (!highlighted[i]) ink[i] = L[i] < 190 ? 1 : 0;
    else ink[i] = L[i] < (localBg[i] ? Math.min(localBg[i] - 45, 190) : 120) ? 1 : 0;
  }
  removeUnderlines(ink, w, h, dpi);
  return { ink, highlighted };
}

/**
 * Erases long, thin horizontal strokes (link underlines, rules). Tesseract can skip a whole underlined line,
 * such as a DOI link. Letters never make a stroke this long in one pixel row, and where a letter touches the
 * underline its pixels are thicker than the stroke, so they stay.
 */
function removeUnderlines(ink, w, h, dpi) {
  const minLen = Math.round(dpi * 0.4);
  const maxThick = Math.max(3, Math.round(dpi / 55));
  const clear = [];
  for (let y = 0; y < h; y += 1) {
    let x = 0;
    while (x < w) {
      if (!ink[y * w + x]) {
        x += 1;
        continue;
      }
      let e = x;
      while (e < w && ink[y * w + e]) e += 1;
      if (e - x >= minLen) {
        for (let c = x; c < e; c += 1) {
          let top = y;
          while (top > 0 && y - top <= maxThick && ink[(top - 1) * w + c]) top -= 1;
          let bottom = y;
          while (bottom < h - 1 && bottom - y <= maxThick && ink[(bottom + 1) * w + c]) bottom += 1;
          if (bottom - top + 1 <= maxThick) clear.push(y * w + c);
        }
      }
      x = e;
    }
  }
  for (const i of clear) ink[i] = 0;
}

/** For each pixel, the largest value among masked pixels within `radius` along its row (van Herk/Gil-Werman). */
function rowWindowMax(values, mask, w, h, radius) {
  const size = 2 * radius + 1;
  const out = new Uint8Array(w * h);
  const fwd = new Uint8Array(w);
  const back = new Uint8Array(w);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const v = mask[row + x] ? values[row + x] : 0;
      fwd[x] = x % size === 0 ? v : Math.max(fwd[x - 1], v);
    }
    for (let x = w - 1; x >= 0; x -= 1) {
      const v = mask[row + x] ? values[row + x] : 0;
      back[x] = x === w - 1 || (x + 1) % size === 0 ? v : Math.max(back[x + 1], v);
    }
    for (let x = 0; x < w; x += 1) {
      const lo = Math.max(0, x - radius);
      const hi = Math.min(w - 1, x + radius);
      out[row + x] = Math.max(back[lo], fwd[hi]);
    }
  }
  return out;
}

/** The highlight color behind a box (hex 'rrggbb'): the average of the most common hue there, or null. */
export function boxHighlightColor(data, width, highlighted, box) {
  const bins = new Map();
  let total = 0;
  let area = 0;
  for (let y = Math.max(0, box.y0); y < box.y1; y += 2) {
    for (let x = Math.max(0, box.x0); x < Math.min(width, box.x1); x += 2) {
      area += 1;
      const i = y * width + x;
      if (!highlighted[i]) continue;
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const l = lum(r, g, b);
      const s = sat(r, g, b);
      if (l < 120 || l > 235 || s < 25) continue;
      const mx = Math.max(r, g, b);
      let hue;
      if (mx === r) hue = ((g - b) / s) * 60;
      else if (mx === g) hue = (2 + (b - r) / s) * 60;
      else hue = (4 + (r - g) / s) * 60;
      const key = Math.round(((hue + 360) % 360) / 20) % 18;
      const bin = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
      bin.n += 1;
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bins.set(key, bin);
      total += 1;
    }
  }
  if (area === 0 || total < area * 0.04) return null;
  const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
  const hex = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
  return `${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}

/**
 * Repairs common OCR slips so they are not graded as the student's mistakes:
 *  - web links ("https:/idoi.org", "htps:/7doi.org", "https://dot.org", "10.10 00/", "10.1038/5…" for "s…", "/].midw" for "/j.midw");
 *  - a period read as a comma after an initial ("W,, L" for "W., L"; "J.,, M" for "J., M");
 *  - "etal" and a period lost before a comma ("et al, 2025" for "et al., 2025", also when the year wraps to the next line);
 *  - a capital I read as a bar ("|").
 */
export function fixOcrText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bh?t?tps?:\s*[/\\|il17#'"“‘’]*\s*[il1]?\s*d[o0][il1t]\.org\s*\/?\s*/gi, 'https://doi.org/')
    .replace(/(doi\.org\/10\.\d+)\s+(\d)/g, '$1$2')
    .replace(/(doi\.org\/\S*\d)\s+(\d[\d-]*\b)/g, '$1$2')
    .replace(/(doi\.org\/10\.1038\/)5(\d{4,5}-)/g, '$1s$2')
    .replace(/(\b10\.\d{4,9}\/\S*?)\](?=[\w.])/g, '$1j')
    .replace(/\b([A-Z])\.?,,/g, '$1.,')
    .replace(/\betal\b/g, 'et al')
    .replace(/\bet al,(?=\s*(?:(?:19|20)\d{2}|$))/g, 'et al.,')
    .replace(/(^|\s)\|(?=\s)/g, '$1I');
}

/**
 * Turns OCR lines into one pdf.js-like page: { items, fills }.
 * `lines` are [{ text, bbox: {x0,y0,x1,y1}, baseline?: {y0,y1}, color? }] in picture pixels;
 * `toPage(x, y)` maps a picture pixel to PDF page coordinates (y up).
 */
export function ocrLinesToPdfPage(lines, toPage) {
  const items = [];
  const fills = [];
  for (const line of lines) {
    const str = fixOcrText(line.text);
    if (!str) continue;
    const baseY = line.baseline && Number.isFinite(line.baseline.y0) ? (line.baseline.y0 + line.baseline.y1) / 2 : line.bbox.y1;
    const [x0, yTop] = toPage(line.bbox.x0, line.bbox.y0);
    const [x1, yBottom] = toPage(line.bbox.x1, line.bbox.y1);
    const [, yBase] = toPage(line.bbox.x0, baseY);
    const height = Math.abs(yTop - yBottom);
    items.push({
      str,
      transform: [height, 0, 0, height, Math.min(x0, x1), yBase],
      width: Math.abs(x1 - x0),
      height,
      fontName: 'ocr',
      hasEOL: true,
    });
    if (line.color) {
      fills.push({
        color: line.color,
        x0: Math.min(x0, x1),
        x1: Math.max(x0, x1),
        y0: Math.min(yTop, yBottom),
        y1: Math.max(yTop, yBottom),
      });
    }
  }
  return { items, fills };
}

/** Flattens Tesseract's blocks → paragraphs → lines into [{ text, bbox, baseline, words: [{ text, bbox }] }]. */
export function tesseractLines(data) {
  const lines = [];
  for (const block of data?.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        if (line.text && line.text.trim()) {
          lines.push({
            text: line.text,
            bbox: line.bbox,
            baseline: line.baseline,
            words: (line.words || []).filter((wd) => wd.text && wd.text.trim()).map((wd) => ({ text: wd.text, bbox: wd.bbox })),
          });
        }
      }
    }
  }
  return lines;
}

/**
 * Turnitin's match marks on a similarity-report page, in page coordinates (y up):
 *  - highlights: colored rectangles over matched words [{ color, x0, y0, x1, y1 }];
 *  - badges: the small numbered labels at the start of each match [{ number, color, x0, y0, x1, y1 }].
 * Badges are the colored shapes that hold a number from the page's text layer.
 */
export function turnitinOverlay(opList, OPS, textItems = []) {
  const highlights = [];
  const shapes = [];
  if (!opList?.fnArray || !OPS) return { highlights, badges: [] };
  const mul = (m, a) => [
    m[0] * a[0] + m[2] * a[1],
    m[1] * a[0] + m[3] * a[1],
    m[0] * a[2] + m[2] * a[3],
    m[1] * a[2] + m[3] * a[3],
    m[0] * a[4] + m[2] * a[5] + m[4],
    m[1] * a[4] + m[3] * a[5] + m[5],
  ];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0];
  let fill = null;
  const stack = [];
  let box = null;
  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];
    if (fn === OPS.save) stack.push({ ctm, fill });
    else if (fn === OPS.restore) ({ ctm, fill } = stack.pop() || { ctm, fill });
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.setFillRGBColor) {
      const rgb = typeof args?.[0] === 'string'
        ? [1, 3, 5].map((k) => parseInt(args[0].replace(/^#/, '').padStart(7, '#').slice(k, k + 2), 16))
        : Array.from(args || []).slice(0, 3).map(Number);
      fill = rgb.length === 3 && rgb.every(Number.isFinite) ? rgb : null;
    } else if (fn === OPS.setFillGray || fn === OPS.setFillCMYKColor || fn === OPS.setFillColorN) fill = null;
    else if (fn === OPS.constructPath) {
      const minMax = args?.[2];
      box = null;
      if (minMax && minMax.length === 4 && minMax.every(Number.isFinite)) {
        const p = apply(ctm, minMax[0], minMax[1]);
        const q = apply(ctm, minMax[2], minMax[3]);
        box = { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) };
      }
    } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke) {
      if (box && fill && Math.max(...fill) - Math.min(...fill) >= 40) {
        const color = fill.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
        const hgt = box.y1 - box.y0;
        if (hgt >= 6 && hgt <= 24 && box.x1 - box.x0 >= 2) shapes.push({ color, ...box });
      }
      box = null;
    } else if (fn === OPS.endPath || fn === OPS.stroke) box = null;
  }
  const numbers = textItems
    .filter((it) => /^\d{1,3}$/.test(String(it.str || '').trim()) && it.transform)
    .map((it) => ({ number: Number(it.str.trim()), x: it.transform[4] + (it.width || 0) / 2, y: it.transform[5] + (it.height || 6) / 3 }));
  const badges = [];
  for (const s of shapes) {
    const num = s.x1 - s.x0 <= 24 && numbers.find((n) => n.x >= s.x0 && n.x <= s.x1 && n.y >= s.y0 && n.y <= s.y1);
    if (num) badges.push({ number: num.number, ...s });
    else highlights.push(s);
  }
  return { highlights, badges };
}

/**
 * Marks which OCR words sit under a Turnitin highlight, and which match number each belongs to.
 * `words` are [{ text, x0, y0, x1, y1 }] in page coordinates, in reading order.
 * A highlight with a badge at its start begins a match; later highlights of the same color continue it.
 * Returns the words as [{ text, match }] (match: the badge number, or null when not highlighted).
 */
export function markTurnitinWords(words, { highlights = [], badges = [] } = {}) {
  // Order highlights top to bottom, left to right, and give each the number of the badge sitting on its start
  const rows = [...highlights].sort((a, b) => b.y1 - a.y1 || a.x0 - b.x0);
  const lastOfColor = {};
  for (const r of rows) {
    const badge = badges.find((bd) => bd.color === r.color && Math.abs(bd.x0 - r.x0) <= 4 && bd.y0 >= r.y1 - 6 && bd.y0 <= r.y1 + 6);
    r.match = badge ? badge.number : lastOfColor[r.color] ?? null;
    if (r.match !== null) lastOfColor[r.color] = r.match;
  }
  return words.map((wd) => {
    const cx = (wd.x0 + wd.x1) / 2;
    const cy = (wd.y0 + wd.y1) / 2;
    const r = rows.find((h) => cx >= h.x0 - 1 && cx <= h.x1 + 1 && cy >= h.y0 - 2 && cy <= h.y1 + 2);
    return { text: wd.text, match: r ? r.match : null };
  });
}

/**
 * Groups marked words (all pages, in reading order) into Turnitin matches:
 * [{ number, matchedWords, pieces: [{ text, matchedWords, spanWords, hits }] }]. A match runs from its first highlighted word to its last;
 * gaps of up to 2 unhighlighted words (a changed word) stay inside it.
 */
export function collectTurnitinMatches(markedWords = []) {
  const matches = [];
  let cur = null;
  let gap = 0;
  const close = () => {
    if (!cur) return;
    while (cur.words.length && cur.words[cur.words.length - 1].match === null) cur.words.pop();
    matches.push({
      number: cur.number,
      text: cur.words.map((w) => w.text).join(' '),
      matchedWords: cur.words.filter((w) => w.match !== null).length,
      spanWords: cur.words.length,
      // One character per word of `text`: 1 = highlighted, 0 = a changed word inside the match
      hits: cur.words.map((w) => (w.match === null ? '0' : '1')).join(''),
    });
    cur = null;
  };
  for (const wd of markedWords) {
    if (wd.match === null) {
      if (cur) {
        gap += 1;
        if (gap > 2) close();
        else cur.words.push(wd);
      }
      continue;
    }
    if (!cur || cur.number !== wd.match) {
      close();
      cur = { number: wd.match, words: [] };
    }
    gap = 0;
    cur.words.push(wd);
  }
  close();
  // A match can be highlighted in several places (separate pieces under one badge number): keep each piece,
  // since copying is judged by the longest run of consecutive words, not by the match's total
  const byNumber = new Map();
  for (const m of matches) {
    const piece = { text: m.text, matchedWords: m.matchedWords, spanWords: m.spanWords, hits: m.hits };
    const prev = byNumber.get(m.number);
    if (prev) {
      prev.pieces.push(piece);
      prev.matchedWords += m.matchedWords;
    } else byNumber.set(m.number, { number: m.number, matchedWords: m.matchedWords, pieces: [piece] });
  }
  return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

/**
 * The biggest picture a page paints, with where it sits on the page: { objId, corners } where corners are the
 * page positions of the picture's top-left and bottom-right. Null when the page paints no picture object.
 */
export function findPageImage(opList, OPS) {
  if (!opList?.fnArray || !OPS) return null;
  const mul = (m, a) => [
    m[0] * a[0] + m[2] * a[1],
    m[1] * a[0] + m[3] * a[1],
    m[0] * a[2] + m[2] * a[3],
    m[1] * a[2] + m[3] * a[3],
    m[0] * a[4] + m[2] * a[5] + m[4],
    m[1] * a[4] + m[3] * a[5] + m[5],
  ];
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let best = null;
  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintImageXObject && typeof args?.[0] === 'string') {
      // Picture space is the unit square; its first row is drawn at y = 1
      const topLeft = apply(ctm, 0, 1);
      const bottomRight = apply(ctm, 1, 0);
      const area = Math.abs((bottomRight[0] - topLeft[0]) * (bottomRight[1] - topLeft[1]));
      if (!best || area > best.area) best = { objId: args[0], topLeft, bottomRight, area };
    }
  }
  return best;
}

// ---- Browser-only: engine, picture extraction, and the reading loop ---------------------------------------

let schedulerPromise = null;

async function getScheduler() {
  if (!schedulerPromise) {
    schedulerPromise = (async () => {
      const { createScheduler, createWorker } = await import('tesseract.js');
      const base = new URL('ocr/', document.baseURI).href;
      const scheduler = createScheduler();
      const count = Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
      for (let i = 0; i < count; i += 1) {
        // OEM 1 = LSTM only, which is what the bundled English data supports
        const worker = await createWorker('eng', 1, {
          workerPath: `${base}worker.min.js`,
          corePath: base,
          langPath: base,
          gzip: true,
        });
        scheduler.addWorker(worker);
      }
      return scheduler;
    })().catch((err) => {
      schedulerPromise = null;
      throw err;
    });
  }
  return schedulerPromise;
}

/** Frees the OCR workers (call after a batch of uploads). */
export async function releaseOcr() {
  if (!schedulerPromise) return;
  const pending = schedulerPromise;
  schedulerPromise = null;
  try {
    const scheduler = await pending;
    await scheduler.terminate();
  } catch {
    // already gone
  }
}

function getPdfObject(page, objId) {
  const store = objId.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    try {
      store.get(objId, resolve);
    } catch {
      resolve(null);
    }
  });
}

/**
 * A pdf.js picture object as RGBA pixels at its own size: { data, width, height }, or null.
 * Raw pixel data (the PDF opened with isOffscreenCanvasSupported: false) is used as is, so every browser gets the
 * same pixels; a browser-made bitmap is copied 1:1 only when that is all there is.
 */
function pdfImageRgba(img) {
  if (!img?.width || !img?.height) return null;
  const { width, height } = img;
  const n = width * height;
  if (img.data) {
    const rgba = new Uint8ClampedArray(n * 4);
    if (img.kind === 3) rgba.set(img.data.subarray(0, rgba.length));
    else if (img.kind === 2) {
      for (let i = 0, j = 0; i < n; i += 1, j += 3) {
        rgba[i * 4] = img.data[j];
        rgba[i * 4 + 1] = img.data[j + 1];
        rgba[i * 4 + 2] = img.data[j + 2];
        rgba[i * 4 + 3] = 255;
      }
    } else if (img.kind === 1) {
      // 1 bit per pixel, rows padded to whole bytes, 1 = white
      const rowBytes = (width + 7) >> 3;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const v = (img.data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
          const i = (y * width + x) * 4;
          rgba[i] = v;
          rgba[i + 1] = v;
          rgba[i + 2] = v;
          rgba[i + 3] = 255;
        }
      }
    } else return null;
    return { data: rgba, width, height };
  }
  if (img.bitmap && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img.bitmap, 0, 0);
    return { data: ctx.getImageData(0, 0, width, height).data, width, height };
  }
  return null;
}

/**
 * Enlarges RGBA pixels to outW × outH with bicubic (Catmull-Rom) interpolation, in plain JavaScript.
 * The browser's own canvas scaling differs between Chrome, Safari and Firefox, and OCR reads the result: doing it
 * here gives every browser the same picture, and so the same text and the same grade.
 */
export function upscaleRgba(src, w, h, outW, outH) {
  const weights = (outN, inN) => {
    const idx = new Int32Array(outN * 4);
    const wt = new Float32Array(outN * 4);
    const ratio = inN / outN;
    for (let o = 0; o < outN; o += 1) {
      const x = (o + 0.5) * ratio - 0.5;
      const x0 = Math.floor(x);
      const t = x - x0;
      const t2 = t * t;
      const t3 = t2 * t;
      const k = [
        -0.5 * t3 + t2 - 0.5 * t,
        1.5 * t3 - 2.5 * t2 + 1,
        -1.5 * t3 + 2 * t2 + 0.5 * t,
        0.5 * t3 - 0.5 * t2,
      ];
      for (let j = 0; j < 4; j += 1) {
        idx[o * 4 + j] = Math.min(inN - 1, Math.max(0, x0 - 1 + j));
        wt[o * 4 + j] = k[j];
      }
    }
    return { idx, wt };
  };
  const cols = weights(outW, w);
  const rows = weights(outH, h);
  // Horizontal pass (RGB only; alpha is opaque)
  const mid = new Float32Array(outW * h * 3);
  for (let y = 0; y < h; y += 1) {
    const rowIn = y * w;
    for (let x = 0; x < outW; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < 4; j += 1) {
        const k = cols.wt[x * 4 + j];
        const i = (rowIn + cols.idx[x * 4 + j]) * 4;
        r += src[i] * k;
        g += src[i + 1] * k;
        b += src[i + 2] * k;
      }
      const m = (y * outW + x) * 3;
      mid[m] = r;
      mid[m + 1] = g;
      mid[m + 2] = b;
    }
  }
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = 0; j < 4; j += 1) {
        const k = rows.wt[y * 4 + j];
        const m = (rows.idx[y * 4 + j] * outW + x) * 3;
        r += mid[m] * k;
        g += mid[m + 1] * k;
        b += mid[m + 2] * k;
      }
      const o = (y * outW + x) * 4;
      out[o] = Math.round(r);
      out[o + 1] = Math.round(g);
      out[o + 2] = Math.round(b);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * The page as a picture to read, at roughly 260–300 dpi: { width, height, pixels, toPage, dpi }.
 * Uses the page's own picture (without anything drawn over it), enlarged here rather than by the browser;
 * otherwise renders the whole page.
 */
async function pagePicture(page, opList, OPS) {
  const [vx0, vy0, vx1, vy1] = page.view;
  const pageArea = Math.abs((vx1 - vx0) * (vy1 - vy0));
  const found = findPageImage(opList, OPS);
  if (found && found.area >= pageArea * 0.5) {
    const img = pdfImageRgba(await getPdfObject(page, found.objId));
    if (img) {
      const widthPt = Math.abs(found.bottomRight[0] - found.topLeft[0]);
      const nativeDpi = img.width / (widthPt / 72);
      const scale = Math.min(3, Math.max(1, Math.round(280 / nativeDpi)), 3400 / img.width);
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);
      const pixels = width === img.width && height === img.height ? img.data : upscaleRgba(img.data, img.width, img.height, width, height);
      const { topLeft: tl, bottomRight: br } = found;
      const toPage = (x, y) => [tl[0] + (x / width) * (br[0] - tl[0]), tl[1] + (y / height) * (br[1] - tl[1])];
      return { width, height, pixels, toPage, dpi: nativeDpi * scale };
    }
  }
  // Fallback: render the page as shown
  const dpi = 260;
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvasContext: ctx, viewport }).promise;
  const toPage = (x, y) => viewport.convertToPdfPoint(x, y);
  return { width: canvas.width, height: canvas.height, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data, toPage, dpi };
}

/**
 * Reads the given pages (0-based indexes) of a pdf.js document from their pictures.
 * `opLists` holds each page's operator list when already fetched. Calls onPage(done, total) as pages finish.
 * Returns a Map of page index → { items, fills }.
 */
export async function readPicturePages(pdf, pageIndexes, OPS, { opLists = {}, onPage } = {}) {
  const scheduler = await getScheduler();
  const results = new Map();
  let done = 0;
  onPage?.(0, pageIndexes.length);
  // As many pages in flight as there are OCR workers, so only a few page pictures are in memory at once
  const queue = [...pageIndexes];
  const lanes = Math.max(1, scheduler.getNumWorkers());
  const readNext = async () => {
    while (queue.length > 0) {
      const index = queue.shift();
      const page = await pdf.getPage(index + 1);
      const opList = opLists[index] || (await page.getOperatorList());
      const { width, height, pixels, toPage, dpi } = await pagePicture(page, opList, OPS);
      const { ink, highlighted } = cleanPageImage(pixels, width, height, { dpi });

      const cleanCanvas = document.createElement('canvas');
      cleanCanvas.width = width;
      cleanCanvas.height = height;
      const out = new ImageData(width, height);
      for (let i = 0; i < ink.length; i += 1) {
        const v = ink[i] ? 0 : 255;
        out.data[i * 4] = v;
        out.data[i * 4 + 1] = v;
        out.data[i * 4 + 2] = v;
        out.data[i * 4 + 3] = 255;
      }
      cleanCanvas.getContext('2d').putImageData(out, 0, 0);

      const { data } = await scheduler.addJob('recognize', cleanCanvas, {}, { blocks: true, text: false });
      const lines = tesseractLines(data).map((l) => ({
        ...l,
        color: boxHighlightColor(pixels, width, highlighted, l.bbox),
      }));
      const pageResult = ocrLinesToPdfPage(lines, toPage);
      // Turnitin's match highlights are drawn over the picture: note which words they cover
      const overlay = turnitinOverlay(opList, OPS, (await page.getTextContent()).items);
      if (overlay.badges.length > 0) {
        const words = lines.flatMap((l) =>
          l.words.map((wd) => {
            const [x0, ya] = toPage(wd.bbox.x0, wd.bbox.y0);
            const [x1, yb] = toPage(wd.bbox.x1, wd.bbox.y1);
            return { text: wd.text, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(ya, yb), y1: Math.max(ya, yb) };
          }),
        );
        pageResult.turnitinWords = markTurnitinWords(words, overlay);
      }
      results.set(index, pageResult);
      page.cleanup();
      done += 1;
      onPage?.(done, pageIndexes.length);
    }
  };
  await Promise.all(Array.from({ length: lanes }, readNext));
  return results;
}
