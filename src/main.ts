import '@fontsource/forum/latin-400.css'; import '@fontsource/forum/latin-ext-400.css'; import '@fontsource-variable/figtree/wght.css'; import './ui/style.css';
import { App } from './app'; import { env } from './platform/env'; import { setCoinBase } from './render/coinArt'; import { h } from './ui/dom';
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** Portada: solo la moneda del logotipo y la firma. Se quita sola en cuanto el juego está listo. */
function cover(act: HTMLElement) {
  return h('div', { id: 'boot' }, h('img.mark', { src: `${import.meta.env.BASE_URL}logo/moneda.webp`, alt: 'The Coin', draggable: false, decoding: 'sync' }), act, h('small.vdp', null, 'vdp games'));
}
async function main() {
  const t0 = performance.now(), ui = document.querySelector('#ui')!, act = h('div.boot-act'), boot = cover(act); ui.append(boot);
  // Con una carga normal no hace falta decir nada; si se alarga, una línea fina cuenta que sigue en marcha.
  const fill = h('i'), slow = setTimeout(() => act.replaceChildren(h('div.load', { role: 'progressbar', 'aria-label': 'Cargando' }, fill)), 4000);
  const fail = (t: string, s: string) => { clearTimeout(slow); act.replaceChildren(h('b', null, t), h('small', null, s), h('button.big', { type: 'button', onclick: () => location.reload() }, 'Reintentar')); };
  try {
    setCoinBase(import.meta.env.BASE_URL); let app: App; try { app = new App(); } catch (e) { console.error(e); fail('Este dispositivo no puede mostrar gráficos 3D', 'El juego necesita WebGL 2. Prueba con un navegador actualizado.'); return; }
    // Los navegadores no dejan sonar hasta el primer toque, sea donde sea: el juego lo aprovecha.
    for (const k of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(k, () => { if (app.audio.ctx || boot.classList.contains('off')) app.audio.unlock(); }, true);
    ui.append(boot); const dev = env.debug || import.meta.env.DEV; if (dev) (window as any).app = app; await app.boot(p => { fill.style.width = `${Math.round(p * 100)}%`; }); clearTimeout(slow); act.replaceChildren();
    // Las pruebas automáticas preparan la partida antes de entrar.
    if (dev && new URLSearchParams(location.search).has('espera')) await new Promise<void>(r => act.replaceChildren(h('button.big', { type: 'button', onclick: () => { act.replaceChildren(); r(); } }, 'Entrar')));
    await wait(Math.max(0, 1500 - (performance.now() - t0))); app.audio.unlock(); await wait(60); if (app.audio.clock !== null) app.audio.intro(.3);   // suena donde se permite sin tocar: la app de Android
    await app.begin(); boot.classList.add('off'); setTimeout(() => boot.remove(), 700);
  } catch (e) { console.error(e); fail('No se ha podido cargar el juego', 'Comprueba la conexión y vuelve a intentarlo.'); }
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); (window.aureo ??= {}).install = e; }); addEventListener('appinstalled', () => { if (window.aureo) window.aureo.install = null; });
void main(); if ('serviceWorker' in navigator && import.meta.env.PROD && !env.native && !env.framed) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
