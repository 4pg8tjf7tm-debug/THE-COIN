import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
export default defineConfig({ base: './', define: { __VERSION__: JSON.stringify(pkg.version), /** dirección pública del juego: la que se enseña fuera del móvil */ __HOME__: JSON.stringify(pkg.homepage) }, worker: { format: 'es' }, build: { target: ['es2020', 'chrome87', 'safari15'], chunkSizeWarningLimit: 1500, assetsInlineLimit: 2048 }, server: { port: 5173, host: '127.0.0.1' }, test: { testTimeout: 60000 } } as any);
