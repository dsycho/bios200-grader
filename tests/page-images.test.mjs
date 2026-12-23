// Reading PDFs whose pages are pictures (Turnitin similarity reports, scans), and the paragraph fixes that
// reading them needed. All names, titles, DOIs and prose here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { PNG } from 'pngjs';

import { DEFAULT_CONFIG } from '../src/data/rubric.js';
import { buildPdfParagraphs, planPdfPages, unreadablePdfMessage, parseDocxDocumentXml } from '../src/utils/documentParser.js';
import {
  cleanPageImage,
  boxHighlightColor,
  fixOcrText,
  ocrLinesToPdfPage,
  tesseractLines,
  findPageImage,
} from '../src/utils/pageOcr.js';
import { runLayer1Analysis } from '../src/utils/complianceAndForensics.js';
import { runLayer2Analysis } from '../src/utils/pechenikLinter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function analyze(paragraphs) {
  const paragraphMeta = paragraphs.map((p) => ({ highlightColor: null, italicSpans: null, hasHangingIndent: null, isHeading: false, ...p }));
  const paper = {
    fileName: 'p.pdf',
    fileType: 'pdf',
    studentName: 'Sam Park',
    rawText: paragraphMeta.map((p) => p.text).join('\n\n'),
    paragraphMeta,
    metadata: { fileType: 'pdf', textSource: 'ocr' },
  };
  const l1 = runLayer1Analysis(paper, DEFAULT_CONFIG);
  return { l1, l2: runLayer2Analysis(l1) };
}

// One text line as OCR gives it, already in page coordinates
const line = (text, x, y, width) => ({ str: text, transform: [12, 0, 0, 12, x, y], width, fontName: 'ocr', hasEOL: true });

test('Turnitin reports: the cover page and originality report are left out; picture pages are read', () => {
  const cover = { hasImage: false, text: 'Paper title by Sam Park Submission date: 1-Dec-2026 Submission ID: 1234567 Word count: 2400' };
  const picture = (i) => ({ hasImage: true, text: i % 3 ? String(i) : '' }); // Turnitin's match numbers are the only text
  const report = [{ hasImage: false, text: 'ORIGINALITY REPORT 12% SIMILARITY INDEX PRIMARY SOURCES' }, { hasImage: false, text: '14 www.example.org Internet Source' }];
  const withChars = (pages) => pages.map((p) => ({ ...p, textChars: p.text.replace(/\s/g, '').length }));

  const turnitin = planPdfPages(withChars([cover, ...Array.from({ length: 10 }, (_, i) => picture(i)), ...report]));
  assert.equal(turnitin.isTurnitinReport, true);
  assert.deepEqual(turnitin.paperPages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(turnitin.picturePages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // A report whose paper pages still have their text: same pages, read as text
  const textReport = planPdfPages(withChars([cover, { hasImage: false, text: 'Abstract '.repeat(80) }, ...report]));
  assert.deepEqual([textReport.paperPages, textReport.picturePages], [[1], []]);

  // A scan: every page is read from its picture. A normal paper with one figure page: nothing is.
  assert.deepEqual(planPdfPages(withChars([picture(0), picture(3)])).picturePages, [0, 1]);
  const normal = planPdfPages(withChars([{ hasImage: false, text: 'Abstract '.repeat(80) }, { hasImage: true, text: 'Figure 1. '.repeat(30) }]));
  assert.deepEqual([normal.isTurnitinReport, normal.picturePages], [false, []]);

  assert.match(unreadablePdfMessage({ fileName: 'r.pdf', isTurnitinReport: true, reason: 'almost no text was found' }), /Turnitin similarity report.*could not be read \(almost no text was found\).*originally submitted/);
  assert.match(unreadablePdfMessage({ fileName: 's.pdf' }), /pages saved as pictures that could not be read/);
});

test('PDF paragraphs: flush-left references split into entries; a later list, a subheading and a "body …" line are handled', () => {
  const G = 27.6;
  let y = 700;
  const next = () => (y -= G);
  const items = [
    // Abstract whose second line happens to start with "body"
    line('Abstract', 72, y, 45),
    line('Grazing studies track forage quality, herd movement, weight gain, and seasonal changes in', 72, next(), 450),
    line('body condition of the animals. These measures respond to rainfall and to how often the', 72, next(), 452),
    line('pastures are rotated.', 72, next(), 160),
    // A subheading with no end punctuation, then an indented paragraph
    line('Rotational grazing and carbon stored in dry pasture soils', 72, next(), 330),
    line('Pastures rested between grazing periods hold more carbon in their upper soil layers, and', 108, next(), 414),
    line('the effect grows with longer rests.', 72, next(), 210),
  ];
  const page2 = [
    line('References', 270, 700, 60),
    // Entries indented as a block (no hanging indent), double-spaced, one starting with run-together initials
    line('Adams, R. et al. 2023. Soil fungi shape seedling growth in dry grasslands. J Plant', 108, 672.4, 420),
    line('Ecol 16(2):101-112. https://doi.org/10.1000/jpe.2023.0101', 108, 644.8, 330),
    line('Ng, LJ., Baker, T. 2024. Mycorrhizal networks move water between neighboring roots.', 108, 617.2, 425),
    line('Ecol Lett 27(4):e14402. https://doi.org/10.1000/ele.2024.4402', 108, 589.6, 335),
    // A list after the references, starting left of them
    line('Times each source was cited:', 72, 562, 150),
    line('Adams et al. (2023): 2', 72, 534.4, 110),
    line('Nget al. (2024): 1', 72, 506.8, 95),
  ];
  const paras = buildPdfParagraphs([{ items, fills: [] }, { items: page2, fills: [] }]);
  const texts = paras.map((p) => p.text);

  assert.equal(paras.find((p) => /^Grazing studies/.test(p.text))?.text.includes('body condition'), true, 'the "body …" line stays in the abstract');
  assert.equal(paras.some((p) => p.isHeading && /^body condition/.test(p.text)), false);
  assert.ok(texts.includes('Rotational grazing and carbon stored in dry pasture soils'), 'the subheading is its own paragraph');

  const refs = paras.filter((p) => /^(Adams|Ng),/.test(p.text));
  assert.deepEqual(refs.map((p) => p.text.slice(0, 12)), ['Adams, R. et', 'Ng, LJ., Bak']);
  assert.deepEqual(refs.map((p) => p.hasHangingIndent), [false, false], 'wrapped lines start at the first line’s margin');
  assert.deepEqual(texts.slice(-3), ['Times each source was cited:', 'Adams et al. (2023): 2', 'Nget al. (2024): 1']);

  // The grader reads two references, flags the missing hanging indents, and skips the count list (even "Nget al.")
  const { l2 } = analyze([
    { text: 'Introduction', isHeading: true },
    { text: 'Fungi help seedlings in dry soil (Adams et al., 2023). Root networks share water (Ng and Baker, 2024).' },
    { text: 'References', isHeading: true },
    ...paras.slice(paras.findIndex((p) => p.text === 'References') + 1),
  ]);
  assert.deepEqual(l2.references.map((r) => `${r.firstAuthorLast} ${r.year}`), ['Adams 2023', 'Ng 2024']);
  assert.ok(l2.references.every((r) => l2.referenceListErrors.some((e) => e.rule === 'hanging_indent' && e.refId === r.id)));
});

test('Word files: a reference’s highlight color is the one behind its words, not its paragraph mark', () => {
  const xml = (pPr, runs) => `<w:p><w:pPr>${pPr}</w:pPr>${runs}</w:p>`;
  const run = (text, fill) => `<w:r><w:rPr>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const doc = [
    // Paragraph mark shaded green, every word shaded orange: the reader sees orange
    xml('<w:rPr><w:shd w:val="clear" w:color="auto" w:fill="93C47D"/></w:rPr>', run('Adams, R. 2023. Soil fungi. ', 'F6B26B') + run('J Plant Ecol 16:1-9.', 'F6B26B')),
    // Mostly green words with one orange word: green
    xml('', run('Baker, T. 2024. Root networks move water. ', '93C47D') + run('Ecol', 'F6B26B') + run(' Lett 27:1-9.', '93C47D')),
    // Paragraph shading (a shaded block) with no run highlight still counts
    xml('<w:shd w:val="clear" w:color="auto" w:fill="FFE599"/>', run('Cruz, A. 2022. Seed banks. Oecologia 1:2-3.')),
  ].join('');
  assert.deepEqual(parseDocxDocumentXml(doc).map((p) => p.highlightColor), ['F6B26B', '93C47D', 'FFE599']);
});

test('Page pictures: highlights and Turnitin badges are removed, text and colored words are kept', () => {
  const W = 400;
  const H = 200;
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  const paint = (x0, y0, x1, y1, [r, g, b]) => {
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) data.set([r, g, b, 255], (y * W + x) * 4);
  };
  paint(20, 50, 380, 90, [246, 178, 107]); // orange highlight band
  for (let x = 40; x < 360; x += 12) paint(x, 58, x + 3, 82, [20, 20, 20]); // black strokes on it
  for (let x = 46; x < 360; x += 24) paint(x, 70, x + 2, 82, [150, 120, 100]); // faint, thin strokes (soft edges)
  paint(100, 34, 126, 60, [236, 60, 223]); // a solid badge over the band's top edge
  for (let x = 40; x < 200; x += 12) paint(x, 130, x + 3, 160, [230, 145, 56]); // orange words on white paper
  const { ink, highlighted } = cleanPageImage(data, W, H, { dpi: 200 });
  const at = (x, y) => ink[y * W + x];

  assert.equal(at(41, 70), 1, 'black text on a highlight');
  assert.equal(at(47, 75), 1, 'a faint stroke on a highlight');
  assert.equal(at(250, 55), 0, 'the highlight itself');
  assert.equal(at(113, 40), 0, 'the badge');
  assert.equal(at(41, 145), 1, 'colored words on white');
  assert.equal(at(300, 145), 0, 'white paper');
  assert.equal(highlighted[70 * W + 250], 1);
  assert.equal(highlighted[145 * W + 41], 0);

  const color = boxHighlightColor(data, W, highlighted, { x0: 20, y0: 50, x1: 380, y1: 90 });
  assert.equal(color, 'f6b26b');
  assert.equal(boxHighlightColor(data, W, highlighted, { x0: 220, y0: 120, x1: 380, y1: 170 }), null);
});

test('Page pictures: link repairs, picture placement, and OCR lines become page text with colors', async () => {
  assert.equal(fixOcrText('Ecol 16:1-9. https:/idoi.org/10.10 00/soil.2021.4417'), 'Ecol 16:1-9. https://doi.org/10.1000/soil.2021.4417');
  assert.equal(fixOcrText('htps:/7doi.org/10.1038/541599-020-01234-5'), 'https://doi.org/10.1038/s41599-020-01234-5');
  assert.equal(fixOcrText('https: #/doi.org/10.1000/abc.12'), 'https://doi.org/10.1000/abc.12');
  assert.equal(fixOcrText('Plain   words,  untouched.'), 'Plain words, untouched.');

  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const opList = {
    fnArray: [OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore, OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore],
    argsArray: [null, [612, 0, 0, 792, 0, 0], ['img_p0_1', 1105, 1430], null, null, [40, 0, 0, 30, 10, 10], ['img_p0_2', 80, 60], null],
  };
  const found = findPageImage(opList, OPS);
  assert.equal(found.objId, 'img_p0_1', 'the full-page picture, not the small logo');
  assert.deepEqual([found.topLeft, found.bottomRight], [[0, 792], [612, 0]]);

  // Picture pixels at 200 dpi → page points
  const toPage = (x, y) => [(x * 72) / 200, 792 - (y * 72) / 200];
  const page = ocrLinesToPdfPage(
    [
      { text: 'References', bbox: { x0: 770, y0: 60, x1: 920, y1: 95 }, baseline: { y0: 92, y1: 92 } },
      { text: 'Adams, R. 2023. Soil fungi. J Plant Ecol 16:1-9. https:/idoi.org/10.1000/x.1', bbox: { x0: 300, y0: 212, x1: 1300, y1: 248 }, color: 'f6b26b' },
    ],
    toPage,
  );
  assert.equal(page.items.length, 2);
  assert.equal(page.items[1].str.endsWith('https://doi.org/10.1000/x.1'), true);
  assert.equal(Math.round(page.items[1].transform[4]), 108);
  assert.deepEqual(page.fills.map((f) => [f.color, Math.round(f.x0), Math.round(f.x1)]), [['f6b26b', 108, 468]]);
  const paras = buildPdfParagraphs([page]);
  assert.deepEqual(paras.map((p) => [p.text.slice(0, 10), p.highlightColor]), [['References', null], ['Adams, R. ', 'f6b26b']]);

  assert.deepEqual(tesseractLines({ blocks: [{ paragraphs: [{ lines: [{ text: 'One line\n', bbox: {}, baseline: {} }, { text: '  ', bbox: {} }] }] }] }).map((l) => l.text), ['One line\n']);
});

test('Page pictures: a made-up reference page is read with the bundled OCR engine', { timeout: 120000 }, async () => {
  const png = PNG.sync.read(fs.readFileSync(path.join(here, 'fixtures/made-up-reference-page.png')));
  const { ink, highlighted } = cleanPageImage(png.data, png.width, png.height, { dpi: 200 });
  const clean = new PNG({ width: png.width, height: png.height });
  for (let i = 0; i < ink.length; i += 1) {
    const v = ink[i] ? 0 : 255;
    clean.data[i * 4] = v;
    clean.data[i * 4 + 1] = v;
    clean.data[i * 4 + 2] = v;
    clean.data[i * 4 + 3] = 255;
  }

  const { createWorker } = await import('tesseract.js');
  const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  const worker = await createWorker('eng', 1, { langPath, gzip: true, cacheMethod: 'none', cachePath: os.tmpdir() });
  let data;
  try {
    ({ data } = await worker.recognize(PNG.sync.write(clean), {}, { blocks: true, text: false }));
  } finally {
    await worker.terminate();
  }
  const lines = tesseractLines(data).map((l) => ({ ...l, color: boxHighlightColor(png.data, png.width, highlighted, l.bbox) }));
  const page = ocrLinesToPdfPage(lines, (x, y) => [(x * 72) / 200, 792 - (y * 72) / 200]);
  const paras = buildPdfParagraphs([page]);

  const { l2 } = analyze([
    { text: 'Introduction', isHeading: true },
    { text: 'Fungi help seedlings in dry soil (Adams et al., 2023). Root networks share water (Baker and Ng, 2024).' },
    ...paras,
  ]);
  assert.deepEqual(
    l2.references.map((r) => `${r.firstAuthorLast} ${r.year} ${r.declaredType}`),
    ['Adams 2023 review', 'Baker 2024 primary'],
    'two entries, with years, typed by the green/orange legend read from the page',
  );
  assert.ok(l2.references.every((r) => /https:\/\/doi\.org\/10\.1000\/(?:jpe\.2023\.0101|ele\.2024\.4402)/.test(r.raw)), 'links are read');
  assert.ok(l2.references.every((r) => l2.referenceListErrors.some((e) => e.rule === 'hanging_indent' && e.refId === r.id)));
  assert.deepEqual(l2.crossCheck.unusedReferences, []);
});
