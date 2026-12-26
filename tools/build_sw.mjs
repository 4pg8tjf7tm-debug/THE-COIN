// Genera dist/sw.js: el juego entero queda disponible sin conexión tras la primera visita.
import fs from 'fs'; import path from 'path'; import { createHash } from 'crypto';
const D = 'dist', all = []; (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? w(f) : all.push(path.relative(D, f).split(path.sep).join('/')); } })(D);
const list = all.filter(f => f !== 'sw.js' && !f.endsWith('.map')), core = list.filter(f => !f.startsWith('coins/')), h = createHash('sha256'); for (const f of list) h.update(f).update(fs.readFileSync(path.join(D, f))); const V = h.digest('hex').slice(0, 12);
fs.writeFileSync(path.join(D, 'sw.js'), `const V='aureo-${V}',CORE=${JSON.stringify(['./', ...core.map(f => './' + f)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('aureo-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||u.pathname.endsWith('.apk'))return;e.respondWith(caches.open(V).then(async c=>{const m=await c.match(r,{ignoreSearch:true,ignoreVary:true});if(m)return m;try{const n=await fetch(r);if(n.ok&&n.status===200)c.put(r,n.clone());return n}catch(x){if(r.mode==='navigate'){const i=await c.match('./');if(i)return i}throw x}}))});
`); console.log('sw.js', V, core.length, 'archivos base,', list.length - core.length, 'imágenes bajo demanda');
