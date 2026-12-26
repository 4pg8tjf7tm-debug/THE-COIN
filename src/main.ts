import '@fontsource/forum/latin-400.css'; import '@fontsource/forum/latin-ext-400.css'; import '@fontsource-variable/figtree/wght.css'; import './ui/style.css';
import { App } from './app'; import { env } from './platform/env'; import { setCoinBase } from './render/coinArt'; import { h } from './ui/dom';
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Portada: el logotipo en dos capas (la arena y la moneda), para que la moneda pueda saltar al entrar. */
function cover(act: HTMLElement) {
  const B = import.meta.env.BASE_URL, img = (f: string, c: string) => h(`img.${c}`, { src: `${B}logo/${f}.webp`, alt: '', draggable: false, decoding: 'sync' });
  return h('div', { id: 'boot' }, h('div.emblem', { role: 'img', 'aria-label': 'Una moneda con el mundo en relieve, sobre la arena' }, img('arena', 'bed'), h('i.shade'), h('div.puff', null, ...Array.from({ length: 14 }, (_, i) => h('i', { style: `--a:${i / 14 * 360 + (i % 3) * 7}deg;--d:${96 + (i * 37) % 60}px;--z:${3 + i % 4}px` }))), h('div.hop', null, h('div.spin', null, img('moneda', 'mcoin')))), h('h1', null, 'The Coin'), h('p', null, 'Monedas bajo la arena'), act, h('small.vdp', null, 'vdp games'));
}
async function main() {
  const ui = document.querySelector('#ui')!, fill = h('i'), act = h('div.boot-act', null, h('div.load', { role: 'progressbar', 'aria-label': 'Cargando' }, fill), h('small', null, 'Desplegando el mapa de Valladolid…')), boot = cover(act); ui.append(boot);
  const fail = (t: string, s: string) => act.replaceChildren(h('b', null, t), h('small', null, s), h('button.big', { type: 'button', onclick: () => location.reload() }, 'Reintentar'));
  try {
    setCoinBase(import.meta.env.BASE_URL); let app: App; try { app = new App(); } catch (e) { console.error(e); fail('Este dispositivo no puede mostrar gráficos 3D', 'El juego necesita WebGL 2. Prueba con un navegador actualizado.'); return; }
    ui.append(boot); if (env.debug || import.meta.env.DEV) (window as any).app = app; await app.boot(p => { fill.style.width = `${Math.round(p * 100)}%`; });
    // El sonido solo puede empezar con un toque: la entrada suena y se mueve desde aquí. Otro toque la acorta.
    const enter = async () => {
      app.audio.unlock(); const calm = app.settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches, FALL = calm ? .15 : 1.18; boot.style.setProperty('--fall', `${FALL}s`); app.audio.intro(FALL); act.inert = true; boot.classList.add('go'); if (calm) boot.classList.add('calm');
      let skip = () => {}; const tap = new Promise<void>(r => { skip = r; }); setTimeout(() => boot.addEventListener('pointerdown', () => skip()), 250); await Promise.race([wait(FALL * 1000 + 950), tap]); await app.begin(); boot.classList.add('off'); setTimeout(() => boot.remove(), 900);
    };
    act.replaceChildren(h('button.big.pop', { type: 'button', style: 'min-width:200px', onclick: () => { if (!boot.classList.contains('go')) void enter(); } }, app.d.tutorial ? 'Continuar' : 'Empezar'), h('small', null, app.phone ? 'Mira al frente al caminar y juega en sitios seguros.' : 'Para buscar monedas, ábrelo en el móvil: se juega caminando.'));
  } catch (e) { console.error(e); fail('No se ha podido cargar el juego', 'Comprueba la conexión y vuelve a intentarlo.'); }
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); (window.aureo ??= {}).install = e; }); addEventListener('appinstalled', () => { if (window.aureo) window.aureo.install = null; });
void main(); if ('serviceWorker' in navigator && import.meta.env.PROD && !env.native && !env.framed) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
