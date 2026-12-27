import { existsSync, readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { defineConfig } from 'vite';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
// Las teselas (unos 750 MB) no viven en el proyecto: se generan con tools/mapa y se publican aparte. En desarrollo se sirven desde MAPA_DIR.
const MAPA = process.env.MAPA_DIR ?? '../es-datos/mapa', tiles = (sv: any) => { sv.middlewares.use('/mapa', (q: any, r: any, _n: () => void) => { const f = join(MAPA, normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '')); if (!existsSync(f)) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', 'application/octet-stream'); r.end(readFileSync(f)); }); };
export default defineConfig({ base: './', plugins: [{ name: 'mapa', configureServer: tiles, configurePreviewServer: tiles }], define: { __VERSION__: JSON.stringify(pkg.version), /** dirección pública del juego: la que se enseña fuera del móvil */ __HOME__: JSON.stringify(pkg.homepage) }, worker: { format: 'es' }, build: { target: ['es2020', 'chrome87', 'safari15'], chunkSizeWarningLimit: 1500, assetsInlineLimit: 2048 }, server: { port: 5173, host: '127.0.0.1' }, test: { testTimeout: 60000 } } as any);
