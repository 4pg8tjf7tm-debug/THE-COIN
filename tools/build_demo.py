"""Prepara demo/ (muestra para un visor incrustado, sin cámara ni ubicación: tutorial, mapa y catálogo) a partir de dist/."""
import base64, json, os, shutil
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); D = os.path.join(R, 'demo'); shutil.rmtree(D, ignore_errors=True); shutil.copytree(os.path.join(R, 'dist'), D)
for f in ('sw.js', 'manifest.webmanifest'): os.remove(os.path.join(D, f))
for f in os.listdir(os.path.join(D, 'icons')):
    if f != 'icon-64.png': os.remove(os.path.join(D, 'icons', f))
for f in ('valladolid', 'safe', 'streets'):  # el visor no sirve binarios a visitantes: van en base64
    p = os.path.join(D, 'data', f + '.bin'); json.dump(base64.b64encode(open(p, 'rb').read()).decode(), open(p[:-4] + '-b64.json', 'w')); os.remove(p)
p = os.path.join(D, 'index.html'); s = open(p).read()
meta = '<meta name="claude:search" content="Muestra de The Coin, un juego de detector de metales y colección de monedas para el móvil. Trae el tutorial completo (barrer el suelo con el detector, excavar la arena con el dedo o el ratón y quedarse la primera moneda), el mapa 3D de Valladolid y el catálogo con monedas reales de todo el mundo en una bandeja. Parecido a una mezcla de Pokémon GO y un álbum numismático, en tonos verde cardenillo, arena y oro.">'
shim = "<script>{const f=window.fetch.bind(window);window.fetch=async(u,o)=>{const m=String(u?.url??u).match(/^(.*)\\.bin(\\?.*)?$/);if(!m)return f(u,o);const s=await(await f(m[1]+'-b64.json')).json(),t=atob(s),b=new Uint8Array(t.length);for(let i=0;i<t.length;i++)b[i]=t.charCodeAt(i);return new Response(b)}}</script>"
s = s.replace('</title>', '</title>\n' + meta, 1).replace('<link rel="manifest" href="./manifest.webmanifest">', '').replace('<link rel="apple-touch-icon" href="./icons/icon-180.png">', '').replace('<script type="module"', shim + '\n  <script type="module"', 1); open(p, 'w').write(s)
