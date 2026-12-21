import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);

/**
 * Serves the Tesseract OCR engine and its English data from this site (ocr/…), so reading a PDF's page
 * pictures (Turnitin reports, scans) makes no outside requests. The browser downloads them only when
 * such a PDF is uploaded; tesseract.js picks the core build the browser supports.
 */
function ocrAssets() {
  const files = () => {
    const tesseractDir = path.dirname(require.resolve('tesseract.js/package.json'));
    const fromTesseract = createRequire(path.join(tesseractDir, 'package.json'));
    const coreDir = path.dirname(fromTesseract.resolve('tesseract.js-core/package.json'));
    const engDir = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
    return {
      'worker.min.js': path.join(tesseractDir, 'dist/worker.min.js'),
      'tesseract-core-lstm.wasm.js': path.join(coreDir, 'tesseract-core-lstm.wasm.js'),
      'tesseract-core-simd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
      'tesseract-core-relaxedsimd-lstm.wasm.js': path.join(coreDir, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
      'eng.traineddata.gz': path.join(engDir, '4.0.0_best_int/eng.traineddata.gz'),
    };
  };
  return {
    name: 'ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').split('?')[0].match(/\/ocr\/([\w.-]+)$/)?.[1];
        const file = name && files()[name];
        if (!file) return next();
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files())) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: fs.readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), ocrAssets()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    open: false,
  },
});
