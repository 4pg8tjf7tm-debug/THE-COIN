/** Controlador del juego: une posición, sensores, señal, excavación, colección y guardado. La lógica vive en core/. */
import { Quaternion } from 'three';
import { GameAudio, type UiSound } from './audio/audio';
import { Beeper } from './core/beeper';
import { Detector, LocalAnchor, SkyGate, anchorRange, type SkyState } from './core/detector';
import { Explored } from './core/explored';
import { VALLADOLID, dist, inside, type XY } from './core/geo';
import { GpsFilter } from './core/gpsFilter';
import { RARITY } from './core/probability';
import { GIFT, SaveStore, fresh, tally, type OwnTreasure, type Save } from './core/save';
import { PLACE_NAME, SafePoints, StreetPoints, TreasureField, type Place, type Treasure } from './core/treasures';
import { Catalog } from './data/catalog';
import { DEMO, TOKENS } from './data/tokens';
import type { Coin } from './data/types';
import { isPhone, env, nativeInfo } from './platform/env';
import { Haptics } from './platform/haptics';
import { NativeLocation, SimLocation, WebLocation, geoPermission, type LocError, type LocationSource } from './platform/location';
import { Orientation, pitchOf, yawOf } from './platform/orientation';
import { backend, persistStorage } from './platform/storage';
import { CameraTracker, GyroTracker, NativeTracker, SimTracker, WebXRTracker, type Tracker } from './platform/tracking';
import { keepAwake } from './platform/wake';
import { CoinView } from './render/coinView';
import { DetectorView } from './render/detectorView';
import { DigView } from './render/digView';
import { Engine, type View } from './render/engine';
import { MapView } from './render/mapView';
import { Hud, type DetInfo } from './ui/hud';
import { Pages } from './ui/pages';
import { Tutorial } from './ui/tutorial';
export type Mode = 'boot' | 'map' | 'detector' | 'dig' | 'reveal';
export interface Target extends Treasure { demo?: boolean; }
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const REG = VALLADOLID;
export class App {
  readonly engine: Engine = new Engine($('#gl'), () => [this.map, this.det, this.dig, this.coin].filter(Boolean)); readonly audio = new GameAudio(); readonly haptics = new Haptics(); readonly ori = new Orientation(); readonly gps = new GpsFilter(); readonly explored = new Explored(REG); readonly region = REG;
  cat!: Catalog; safe!: SafePoints; private streets!: StreetPoints; field!: TreasureField; store!: SaveStore; map: MapView; det: DetectorView; dig: DigView; coin: CoinView; hud: Hud; pages: Pages; tutorial: Tutorial | null = null;
  /** Siempre cierto en el juego de verdad; falso solo en las pruebas automáticas. */ real = !env.forceTest; /** Con GPS y sensores se sale a buscar; en un ordenador se ve el mapa y la colección. */ phone = isPhone() || env.forceTest; mode: Mode = 'boot'; sim: SimLocation | null = null; private loc!: LocationSource; locState: 'off' | 'waiting' | 'ok' | LocError = 'off'; oriOk = false; camDenied = false;
  tracker: Tracker | null = null; readonly detector = new Detector(); readonly anchor = new LocalAnchor(); readonly sky = new SkyGate(); skyState: SkyState = 'idle';
  player: XY | null = null; near: Target[] = []; nearest: { t: Target; d: number } | null = null; digTarget: Target | null = null; current: { t: Target; coin: Coin; first: boolean; /** se ha sumado a la colección */ added?: boolean } | null = null; demo: Target | null = null; demoAnchored = false;
  private readonly beeper = new Beeper(); private pulseId: ReturnType<typeof setInterval> | null = null; private sensed = 0; private stall = .03; private aim = 0; private info: DetInfo | null = null; private lastScan = 0; private holdDig = 0; private lastPos: XY | null = null; private exT = 0; private metersAcc = 0; private anchoredAt = 0; private secs = 0; keys = new Set<string>(); private base: string; xrOk = false; private trackerBusy = false; private digLoading = false; private viewerBack: View | null = null; private ready = false;
  constructor() {
    this.base = import.meta.env.BASE_URL; const e = this.engine; this.map = new MapView(e.gl, $('#labels')); this.det = new DetectorView(e.gl); this.coin = new CoinView(e.gl);
    this.dig = new DigView(e.gl, { onScrape: (s, m) => this.audio.scrape(s, m), onSlide: r => this.audio.slides(r), onGlimpse: () => { this.audio.metal(); this.haptics.metal(); this.tutorial?.on('glimpse'); }, onExposure: () => {}, onReady: () => { this.haptics.ready(); this.hud.digReady(true); this.tutorial?.on('ready'); }, onLift: () => this.claim(), onLifted: () => this.reveal(), onDirty: () => this.saveDig() });
    this.hud = new Hud(this); this.pages = new Pages(this); e.onFrame = (dt, t) => this.tick(dt, t); addEventListener('resize', () => e.resize()); new ResizeObserver(() => e.resize()).observe($('#stage')); e.resize(); this.input();
    document.addEventListener('visibilitychange', () => this.visibility()); addEventListener('pagehide', () => { if (this.ready) { this.saveDig(true); this.store.flush(); } });
  }
  get d() { return this.store.data; } get settings() { return this.d.settings; } get test() { return !this.real; }
  /** El GPS dice que estás fuera del terreno de juego. */ get away() { return !!this.player && !inside(REG, this.player); }
  coinOf(id: string): Coin | undefined { return this.cat.get(id) ?? TOKENS.find(t => t.id === id); }
  // ------------------------------------------------------------------ arranque
  async boot(progress: (p: number) => void) {
    progress(.04); const fonts = Promise.all([document.fonts.load('400 20px Forum', 'THE COIN Á 123'), document.fonts.load('700 20px "Figtree Variable"', 'The Coin á')]).catch(() => {}); const cat = Catalog.load(this.base).then(c => { this.cat = c; progress(.35); }); const safe = Promise.all([SafePoints.load(REG, this.base), StreetPoints.load(REG, this.base)]).then(([s, c]) => { this.safe = s; this.streets = c; }); this.store = new SaveStore(backend(), this.slot()); this.store.onError = () => this.hud.toast('No se ha podido guardar: el almacenamiento está lleno o bloqueado.'); await Promise.all([fonts, cat, safe, this.store.load(), WebXRTracker.available().then(x => { this.xrOk = x && !env.native; })]); progress(.5);
    this.sow(); this.explored.load(this.d.explored); await this.map.load(REG, this.base, p => progress(.5 + p * .46)); this.map.theme(); (this.map as any).explored = this.explored; this.applySettings(); this.pages.refresh(); progress(1); this.ready = true;
  }
  /** La partida normal, la de prueba y la de depuración nunca se mezclan. */ slot() { return env.debug ? 'aureo-depuracion' : this.real ? 'aureo' : 'aureo-prueba'; }
  applySettings() { const s = this.settings, rm = s.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches; this.audio.setVolume(s.sound); this.audio.ambient(s.music); this.haptics.on = s.haptics; this.haptics.thumb?.enable(s.haptics && (this.engine.view === this.det || this.engine.view === this.dig)); this.engine.quality = s.quality; this.engine.resize(); this.dig.reduceMotion = this.coin.reduceMotion = rm; this.map.showExplored = this.d.ui.showExplored; }
  /** Primer gesto del jugador: desbloquea el sonido y entra. */
  async begin() {
    this.audio.unlock(); void persistStorage(); this.engine.set(this.map); this.engine.start(); this.mode = 'map'; this.hud.show('map'); this.map.setPlayer(null, 0, null); this.map.jump(REG.start, 1500);
    if (import.meta.env.DEV && this.test) this.startSim(); else if (this.phone) { this.loc = env.native ? new NativeLocation() : new WebLocation(); if (await geoPermission() === 'granted') this.startLocation(); if (env.native || !(window as any).DeviceOrientationEvent?.requestPermission) this.oriOk = true; if (this.oriOk) this.ori.start(); }
    if (!this.d.tutorial) this.startTutorial(); else { if (this.gift()) this.hud.toast('La moneda del tutorial ya está en tu colección.', 5200); this.afterStart(); }
  }
  /** La moneda del tutorial es del jugador, una vez por partida. A quien ya lo hizo antes de esta versión se le debía. */
  private gift(): boolean { const D = this.d; if (GIFT in D.finds) return false; D.finds[GIFT] = { c: DEMO, t: Date.now(), p: 'el tutorial' }; D.stats.best ??= DEMO; void this.store.commit(); this.pages.refresh(); return true; }
  afterStart() { setTimeout(() => this.warm(), 1800); if (this.d.dig) this.hud.refreshMap(); if (!this.phone) this.pages.needPhone(); else if (this.locState === 'off' && this.real) this.pages.askLocation(() => this.startLocation()); }
  /** Compila los materiales del detector mientras se mira el mapa. Solo si el móvil sabe hacerlo sin detenerse. */
  private warm() { const g = this.engine.gl; if (this.mode === 'map' && !document.hidden && g.extensions.has('KHR_parallel_shader_compile')) void g.compileAsync(this.det.scene, this.det.cam).catch(() => {}); }
  startTutorial() { this.tutorial?.end(); this.tutorial = new Tutorial(this, () => { this.tutorial = null; this.demo = null; document.querySelector('#ui')!.classList.remove('withtut'); if (!this.d.tutorial) { this.d.tutorial = true; void this.store.commit(); } void this.toMap(); this.afterStart(); }); }
  private startSim(from?: XY) { this.sim ??= new SimLocation(from ?? { x: REG.start.x, y: REG.start.y }); this.loc = this.sim; this.startLocation(); }
  startLocation() { this.locState = 'waiting'; this.hud.refreshMap(); this.loc.start(f => { const first = this.locState !== 'ok'; this.locState = 'ok'; this.gps.push(f); if (first && this.gps.position(Date.now())) { const p = this.gps.position(Date.now())!; if (inside(REG, p)) { this.map.setPlayer(p, this.gps.acc, null); if (this.mode === 'map') { this.map.recenter(); } } else if (!this.test) this.pages.outside(); this.hud.refreshMap(); } }, e => { if (e === 'timeout' && this.locState === 'ok') return; this.locState = e; this.hud.refreshMap(); if (e === 'denied') this.pages.locationDenied(); }); }
  retryLocation() { this.loc.stop(); this.startLocation(); }
  private visibility() { if (!this.ready) return; if (document.hidden) { this.saveDig(true); this.saveExplored(); this.store.flush(); this.audio.suspend(); this.loc?.stop(); this.haptics.stop(); this.ori.stop(); if (this.mode === 'detector' && this.tracker && this.tracker.kind !== 'prueba') this.toMap(); } else { this.audio.resume(); if (this.real && this.oriOk && (this.mode === 'map' || this.mode === 'detector')) this.ori.start(); if (this.locState === 'ok' || this.locState === 'waiting') this.startLocation(); this.map.theme(); } }
  // ------------------------------------------------------------------ bucle
  private tick(dt: number, t: number) {
    const now = Date.now(); if (import.meta.env.DEV && this.sim && !this.pages.open) this.simMove(dt); const p = this.gps.position(now), q = this.gps.quality(now);
    if (p) { this.player = p; if (this.lastPos) { const s = dist(p, this.lastPos); if (s > .4 && s < 30) { this.metersAcc += s; this.lastPos = p; } else if (s >= 30) this.lastPos = p; } else this.lastPos = p; if (q !== 'lost' && this.gps.acc < 40 && !this.demo && inside(REG, p) && this.explored.visit(p) && t - this.exT > 6) { this.exT = t; this.saveExplored(); } }
    this.secs += dt; if (this.secs > 10) { this.d.stats.seconds += this.secs; this.d.stats.meters += this.metersAcc; this.secs = this.metersAcc = 0; if (this.mode !== 'dig') this.store.touch(2000); }
    if (this.mode === 'map') { const h = this.real ? (this.oriOk && this.ori.has ? this.ori.heading : null) : this.simHeading(); this.map.setPlayer(p && inside(REG, p) ? p : null, this.gps.acc, h); this.hud.tickMap(q); } else if (this.mode === 'detector') { this.sense(); if (this.info) this.hud.tickDetector(this.info, dt); } this.tutorial?.tick(dt); this.pages.debug?.tick(t);
  }
  private simHeading() { const v = this.sim!; return Math.hypot(v.vx, v.vy) > .3 ? Math.atan2(v.vx, v.vy) : this.tracker?.kind === 'prueba' ? -(this.tracker as SimTracker).yaw : 0; }
  /** Solo en las pruebas automáticas: en el juego se camina de verdad. */
  private simMove(dt: number) {
    const K = this.keys, x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0), y = (K.has('w') || K.has('arrowup') ? 1 : 0) - (K.has('s') || K.has('arrowdown') ? 1 : 0), l = Math.hypot(x, y); if (this.mode !== 'map' && this.mode !== 'detector') return;
    const run = K.has('shift') || (this.mode === 'map' && l > .9 && this.map.dist > 900) ? 6 : 1, v = l > .05 ? Math.min(1, l) * (this.mode === 'map' ? 4.2 : 1.35) * run : 0, a = this.mode === 'map' ? this.map.az : -(this.tracker as SimTracker | null ?? { yaw: 0 }).yaw, ux = l ? x / l : 0, uy = l ? y / l : 0, dx = (Math.cos(a) * ux + Math.sin(a) * uy) * v * dt, dy = (-Math.sin(a) * ux + Math.cos(a) * uy) * v * dt; const s = this.sim!; const n = { x: s.pos.x + dx, y: s.pos.y + dy }; if (inside(REG, n)) { s.move(dx, dy, dt); if (this.tracker && this.mode === 'detector') { this.tracker.x += dx; this.tracker.z -= dy; } } if (v && this.mode === 'map') this.map.follow = true;
  }
  isClaimed = (id: string): number | undefined => this.d.finds[id]?.t;
  /** Tesoros vivos alrededor. Nunca se muestran en el mapa. Los escondites propios se guardan en la partida, en pausa hasta la versión en línea. */
  scan(p: XY, r = 95): Target[] { if (!inside(REG, p)) return []; return this.field.near(p, r, this.d.cells, this.isClaimed, Date.now()); }
  private q = new Quaternion();
  /**
   * Reloj de la señal: sensores → bobina → intensidad → pitidos y vibración. Lo mueve un temporizador propio (y además cada
   * fotograma, para dibujar con la postura más fresca), así que el detector responde igual aunque el móvil dibuje a 20 FPS.
   */
  private startSense() { this.stopSense(); this.sensed = 0; this.aim = 0; this.stall = .03; this.info = null; this.beeper.reset(); this.pulseId = setInterval(() => this.sense(), 16); }
  private stopSense() { if (this.pulseId !== null) clearInterval(this.pulseId); this.pulseId = null; }
  private sense() {
    if (this.mode !== 'detector' || !this.tracker || document.hidden) return; const n = performance.now(), gap = this.sensed ? (n - this.sensed) / 1000 : .016; if (gap < .007) return; this.sensed = n; this.stall += (Math.max(.016, Math.min(.25, gap)) - this.stall) * (gap > this.stall ? .5 : .03); this.tickDetector(Math.min(.1, gap), n / 1000, Date.now());
  }
  private tickDetector(dt: number, t: number, now: number) {
    const T = this.tracker; if (!T) return; if (T instanceof CameraTracker) T.rate = [15, 24, 30][this.engine.tier]!; T.update(dt); this.det.setPose(T.x, T.y, T.z, this.q.copy(T.q)); this.det.solve(dt); const pitch = pitchOf(T.q), prev = this.skyState, valid = T.state === 'ok'; if (!!T.blind !== this.blind) { this.blind = !!T.blind; this.lights(T); } this.skyState = this.sky.update(pitch); if (prev !== this.skyState && (prev === 'off' || this.skyState === 'off')) { this.audio.power(this.skyState !== 'off'); this.haptics.tap(); }
    this.aim = this.skyState === 'search' && valid ? this.aim + dt : 0;
    let far = Infinity; if (this.demo) { this.near = [this.demo]; far = 3; if (!this.demoAnchored && this.skyState === 'search' && valid) { const y = yawOf(T.q); this.anchor.bring(this.demo.id, { x: T.x, z: T.z }, -y + .75, 60); this.demoAnchored = true; this.anchoredAt = t; } this.nearest = { t: this.demo, d: 3 }; }
    else if (this.player) {
      const P = this.player; if (t - this.lastScan > .4) { this.lastScan = t; this.near = this.scan(P); const n = this.near.map(x => ({ t: x, d: dist(x, P) })).sort((a, b) => a.d - b.d); this.nearest = n[0] ?? null; for (const a of this.anchor.list) { const e = n.find(x => x.t.id === a.id); if (!e || e.d > 40 + this.gps.acc) this.anchor.drop(a.id); } }
      if (this.nearest) {
        far = this.nearest.d = dist(this.nearest.t, P); const id = this.nearest.t.id, lim = this.sim ? 8 : anchorRange(this.gps.acc);
        // Con seguimiento métrico se puede fijar sobre la marcha; con el resto hay que estar parado, o casi, y apuntando al suelo un instante.
        const still = this.sim || T.metric || !this.gps.walking(now) || (this.aim > 1 && this.gps.speed < .8);
        if (far < lim && !this.anchor.get(id) && this.aim > 0 && still && this.anchor.list.length < 3) { const head = this.sim ? 0 : this.ori.heading !== null ? this.ori.heading + yawOf(T.q) : 0; this.anchor.anchor(id, this.nearest.t, P, { x: T.x, z: T.z }, T.reach, head, this.nearest.t.seed, !this.sim && far < Math.max(this.gps.acc, 4) ? -yawOf(T.q) : null); this.anchoredAt = t; } if (this.anchor.get(id)) far = valid ? Math.min(far, 6) : Infinity;
      }
      if (this.gps.quality(now) === 'lost' && !this.anchor.list.length) far = Infinity;
    }
    const r = this.detector.update(this.det.coil, this.anchor.list, far, this.skyState, valid, dt); this.det.active = this.skyState !== 'off';
    // Se programa por delante lo que tarda en volver a tocarnos el turno: un fotograma atascado no se come ningún pitido.
    { const c = this.audio.clock, k = c ?? performance.now() / 1000, lag = c === null ? 0 : this.audio.latency; for (const b of this.beeper.plan(k, Math.min(.22, Math.max(.03, this.stall * 1.6)), this.skyState === 'off' ? 0 : r.s, r.centred && this.skyState === 'search')) { this.audio.beep(b.at, b.s, b.on, b.alt); this.haptics.beep(b.s, b.on, (b.at - k + lag) * 1000); this.beeps++; } }
    if (r.locked && r.target) { const g = this.near.find(x => x.id === r.target); if (g && this.digTarget?.id !== g.id) { this.digTarget = g; this.audio.lock(); this.haptics.lock(); this.hud.offerDig(true); this.tutorial?.on('lock'); } this.holdDig = 5; } else if (this.digTarget && ((this.holdDig -= dt) <= 0 || r.near < .22)) { this.digTarget = null; this.hud.offerDig(false); }
    this.info = { sky: this.skyState, tracker: T, gps: this.gps.quality(now), moving: this.gps.walking(now) && !this.sim, pitch, anchored: !!this.anchor.list.length, waited: this.anchor.list.length ? t - this.anchoredAt : 0 };
  }
  private blind = false;
  /** Se ha ido la luz o ha vuelto. A oscuras la cámara no mide pasos: manda la ubicación y lo ya fijado se acerca a donde llega el giro. */
  private lights(T: Tracker) { if (T.blind) for (const a of this.anchor.list) if (Math.hypot(a.x - T.x, a.z - T.z) > T.reach) this.anchor.bring(a.id, { x: T.x, z: T.z }, Math.atan2(a.x - T.x, -(a.z - T.z)), 50); this.hud.toast(T.blind ? 'Hay poca luz: sigo con tu ubicación y el giro del móvil.' : 'Vuelve a haber luz: uso otra vez la cámara.', 4200); }
  /** Muestra de lo que se oye y se siente a una distancia dada (ayuda de los ajustes). */
  sample(s: number, on = false) { this.audio.unlock(); this.haptics.stop(); const b = new Beeper(), t0 = (this.audio.clock ?? performance.now() / 1000) + .05; for (const x of [0, 1, 2, 3]) for (const e of b.plan(t0 + x * .65, .65, s, on)) { this.audio.beep(e.at, e.s, e.on, e.alt); this.haptics.beep(e.s, e.on, (e.at - t0 + this.audio.latency) * 1000 + 50); } }
  /** Pitidos emitidos en esta sesión de búsqueda (para pruebas y depuración). */ beeps = 0;
  /** Si la cámara no encuentra textura en este suelo, se sigue solo con el giro del móvil. */
  async dropToGyro() { const T = this.tracker; if (!T || T.kind === 'giro' || T.kind === 'prueba') return; T.onEnd = undefined; T.stop(); (this.det as any).xr = false; const g = new GyroTracker(this.ori); await g.start(); this.anchor.clear(); this.detector.reset(); this.digTarget = null; this.hud.offerDig(false); this.demoAnchored = false; this.tracker = g; this.det.enter(); this.view(this.det); this.hud.toast('Listo. Barre girando el móvil a los lados.'); }
  /** «No puedo llegar»: acerca el objetivo a la zona segura inmediata. */
  bringCloser() { const T = this.tracker, n = this.nearest; if (!T || !n || !this.anchor.get(n.t.id)) return; this.anchor.bring(n.t.id, { x: T.x, z: T.z }, -yawOf(T.q), n.t.seed + Math.floor(Math.random() * 99)); this.detector.reset(); this.hud.toast('Hecho: está a menos de un paso y medio de ti. No hace falta que te muevas.'); }
  // ------------------------------------------------------------------ modos
  private view(v: View) { this.engine.set(v); this.haptics.thumb?.enable(this.haptics.on && (v === this.det || v === this.dig)); }
  private async veil(f: () => void | Promise<void>) { const v = this.hud.veil; v.classList.add('on'); await new Promise(r => setTimeout(r, 300)); try { await f(); } finally { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); v.classList.remove('on'); } }
  async toDetector(demo?: Target) {
    if (!this.phone && !this.tutorial && !demo) { this.pages.needPhone(); return; } if (this.trackerBusy || this.mode === 'detector') return; this.trackerBusy = true; if (this.tutorial && !demo) demo = this.tutorial.target;
    try {
      this.demo = demo ?? null; this.demoAnchored = false; if (this.real && !this.oriOk) { const r = await Orientation.request(); this.oriOk = r === 'granted'; } const T = await this.makeTracker(!!demo); if (!T) return; this.tracker = T; this.blind = false; this.anchor.clear(); this.detector.reset(); this.digTarget = null; this.sky.state = 'idle'; this.near = []; this.nearest = null; this.lastScan = 0; T.onEnd = () => { if (this.mode === 'detector') { this.hud.toast('Se ha cerrado el seguimiento espacial.'); this.toMap(); } };
      await this.veil(async () => { this.audio.setDuck(.25); if (T.kind !== 'webxr') this.view(this.det); this.mode = 'detector'; this.det.enter(); this.hud.show('detector'); this.hud.offerDig(false); this.startSense(); }); if (this.settings.keepAwake) void keepAwake(true); this.tutorial?.on('detector');
    } finally { this.trackerBusy = false; }
  }
  /** ¿Llegan datos de movimiento? Tener permiso no basta: un ordenador lo concede y no envía nada. */
  private async hasMotion() { if (!this.oriOk) return false; this.ori.start(); for (let i = 0; i < 25 && !this.ori.has; i++) await new Promise(r => setTimeout(r, 40)); return this.ori.has; }
  /** Elige el mejor seguimiento disponible y baja un escalón si uno falla o se deniega. */
  private async makeTracker(demo: boolean): Promise<Tracker | null> {
    if (this.test) { const s = this.tracker?.kind === 'prueba' ? this.tracker as SimTracker : new SimTracker(); await s.start(); s.x = s.z = 0; s.pitch = -.74; return s; }
    if (!await this.hasMotion()) { if (demo) { const s = new SimTracker(); await s.start(); s.pitch = -.74; return s; } this.pages.noSensors(); return null; } this.ori.calib = this.settings.calib;
    const want = this.settings.track, ni = nativeInfo(); this.ori.start(); this.ori.recenter(); if (!demo && this.settings.precise) {
      if (env.native && ni?.arcore === 'yes' && want !== 'giro' && want !== 'camara') try { const t = new NativeTracker(this.ori); await t.start(); return t; } catch { this.hud.toast('ARCore no está disponible ahora. Uso la cámara como alternativa.'); }
      if (want === 'webxr' && this.xrOk) try { const t = new WebXRTracker(this.engine, document.querySelector('#stage')!); this.view(this.det); (this.det as any).xr = true; await t.start(); return t; } catch { (this.det as any).xr = false; this.hud.toast('El navegador no ha podido abrir la realidad aumentada.'); }
      if (want !== 'giro' && CameraTracker.available() && !this.camDenied) { const ok = this.d.ui.camExplained || await this.pages.explainCamera(); if (ok) { this.d.ui.camExplained = true; const t = new CameraTracker(this.ori); try { await t.start(); return t; } catch { t.stop(); this.camDenied = true; this.hud.toast('Sin cámara: el barrido usará solo la orientación del móvil.'); } } else this.camDenied = true; }
    }
    const g = new GyroTracker(this.ori); await g.start(); return g;
  }
  private dropTracker() { this.stopSense(); this.tracker?.stop(); (this.det as any).xr = false; if (!this.test) this.tracker = null; void keepAwake(false); this.haptics.stop(); }
  toMap() { this.saveDig(true); this.dropTracker(); this.digLoading = false; this.demo = null; const go = () => { this.dig.unload(); this.audio.scrape(0, 0); this.audio.slides(0); this.audio.setDuck(.8); this.view(this.map); this.mode = 'map'; if (this.real && this.oriOk && !document.hidden) this.ori.start(); this.map.theme(); this.hud.show('map'); this.hud.refreshMap(); if (this.map.follow) this.map.recenter(); this.tutorial?.on('map'); }; if (this.mode === 'map' || this.mode === 'boot') { go(); return Promise.resolve(); } return this.veil(go); }
  // ------------------------------------------------------------------ excavación
  async startDig(t?: Target) {
    const g = t ?? this.digTarget; if (!g || this.digLoading) return; const sv = this.d.dig, /* una excavación a medias conserva su moneda aunque cambie el sorteo */ c = this.coinOf(sv?.tid === g.id ? sv.coin : g.coin); if (!c) return; this.digLoading = true; this.audio.unlock(); const saved = sv && sv.tid === g.id ? sv.sand : undefined;
    if (!g.demo && (!sv || sv.tid !== g.id)) { this.d.dig = { tid: g.id, coin: g.coin, seed: g.seed, place: g.place, at: Date.now(), ...(g.own ? { own: true } : {}), ...(g.note ? { note: g.note } : {}) }; void this.store.commit(); }
    this.current = { t: g, coin: c, first: false }; this.hud.offerDig(false); await this.veil(async () => { this.dropTracker(); this.ori.stop(); this.audio.setDuck(.12); await this.dig.load(c, g.seed, saved); this.view(this.dig); this.mode = 'dig'; this.hud.show('dig'); this.hud.digReady(this.dig.ready); }); this.digLoading = false; if (this.settings.keepAwake) void keepAwake(true); this.tutorial?.on('dig');
  }
  resumeDig() { const p = this.d.dig; if (p) void this.startDig({ id: p.tid, coin: p.coin, seed: p.seed, place: (p.place ?? 0) as Place, x: 0, y: 0, ...(p.own ? { own: true } : {}), ...(p.note ? { note: p.note } : {}) }); }
  private saveDig(sync = false) { if (this.mode !== 'dig' || !this.current || this.current.t.demo || this.dig.phase !== 'dig' || !this.d.dig || this.d.dig.tid !== this.current.t.id) return; this.d.dig.sand = this.dig.sand.serialize(); if (!sync) this.store.touch(600); else this.store.touch(0); }
  private saveExplored() { if (this.demo) return; this.d.explored = this.explored.save(); this.store.touch(1200); }
  private sow() { this.field = new TreasureField(REG, this.safe, this.d.seed, this.cat.pick, this.streets); this.field.hold = id => !!this.anchor.get(id); }
  /** Sustituye la partida en caliente (al importar) y vuelve a sembrar el terreno con su semilla. */
  replaceSave(d: Save) { this.store.data = d; this.sow(); this.explored.load(d.explored); this.applySettings(); this.pages.refresh(); this.hud.refreshMap(); void this.store.commit(); }
  async wipe() { const s = fresh(); this.replaceSave(s); await this.store.commit(); this.ready = false; location.reload(); }
  clearExplored() { this.explored.clear(); this.d.explored = []; void this.store.commit(); }
  /** La moneda se anota en el instante en que se levanta: si la aplicación se cierra aquí, ya es del jugador y no puede repetirse. */
  private claim() {
    const c = this.current; if (!c) return; this.audio.slides(0); this.audio.pour(); this.haptics.lift(); this.hud.digReady(false); this.audio.ring(c.coin.dm, .7); this.tutorial?.on('lift'); const now = Date.now(), D = this.d, demo = !!c.t.demo, key = demo ? GIFT : c.t.id; if (demo) D.tutorial = true; else D.dig = null; if (!demo || !(key in D.finds)) D.stats.digs++;
    if (c.t.own) { const o = D.own.find(o => o.id === c.t.id); if (o) o.found = now; } else if (!(key in D.finds)) { c.first = !tally(D).has(c.coin.id); c.added = true; D.finds[key] = { c: c.coin.id, t: now, p: demo ? 'el tutorial' : PLACE_NAME[c.t.place] ?? 'un lugar público' }; const b = D.stats.best ? this.coinOf(D.stats.best) : null; if (!b || this.cat.p(c.coin.id) < this.cat.p(b.id)) D.stats.best = c.coin.id; } void this.store.commit(); this.pages.refresh();
  }
  private reveal() { const c = this.current; if (!c) return; this.mode = 'reveal'; const r = c.coin.r; this.audio.ring(c.coin.dm); this.audio.reveal(c.t.own ? 1 : r); this.haptics.reveal(r); this.dig.celebrate(c.t.own ? 1 : r, RCOL[r]!); this.hud.reveal(c); this.tutorial?.on('reveal'); }
  async afterReveal() { this.current = null; const n = this.d.dig; void n; if (this.tutorial) { this.tutorial.on('closed'); return; } this.dig.calm(); await this.toMap(); }
  async keepSearching() { this.current = null; this.dig.calm(); this.mode = 'map'; this.dig.unload(); await this.toDetector(); if ((this.mode as Mode) !== 'detector') await this.toMap(); }
  // ------------------------------------------------------------------ visor
  openViewer(c: Coin) { this.viewerBack ??= this.engine.view; this.engine.paused = false; this.view(this.coin); void this.coin.show(c, RCOL[c.r]!); }
  closeViewer() { const b = this.viewerBack; this.viewerBack = null; if (b) this.view(b); }
  // ------------------------------------------------------------------ entrada
  private input() {
    const s = $('#surface'); let lx = 0, ly = 0, drag = -1; const at = (e: PointerEvent) => { const r = s.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const send = (type: 'down' | 'move' | 'up', e: PointerEvent) => { const [x, y] = at(e), v = this.engine.view; if (v === this.map) this.map.pointer(type, e.pointerId, x, y); else if (v === this.coin) this.coin.pointer(type, e.pointerId, x, y, e.timeStamp); else if (v === this.dig) this.dig.pointer(type, e.pointerId, x, y, e.timeStamp, e.pressure, Math.max(e.width, e.height)); else if (v === this.det && this.tracker?.kind === 'prueba') { if (type === 'down') { drag = e.pointerId; lx = x; ly = y; } else if (type === 'move' && drag === e.pointerId) { const k = 1.7 / Math.max(320, this.engine.h) * 1.35; (this.tracker as SimTracker).look((x - lx) * k, (y - ly) * k); lx = x; ly = y; } else if (type === 'up') drag = -1; } };
    s.addEventListener('pointerdown', e => { this.audio.unlock(); try { s.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ } send('down', e); if (this.engine.view === this.map) this.tutorial?.on('mapdrag'); });
    s.addEventListener('pointermove', e => { if (this.engine.view === this.dig && e.getCoalescedEvents) { const l = e.getCoalescedEvents(); if (l.length > 1) { for (const c of l) send('move', c); return; } } send('move', e); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) s.addEventListener(k, e => send('up', e)); s.addEventListener('contextmenu', e => e.preventDefault());
    this.haptics.thumb?.attach(s); this.uiSounds();
    s.addEventListener('wheel', e => { e.preventDefault(); const r = s.getBoundingClientRect(); if (this.engine.view === this.map) this.map.zoom(Math.exp(e.deltaY * .0012)); else if (this.engine.view === this.coin) this.coin.wheel(e.deltaY, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches?.('input,textarea')) return; const k = e.key.toLowerCase(); this.keys.add(k); if (k === 'escape') this.back(); if ((k === ' ' || k === 'enter') && this.mode === 'detector' && this.digTarget && !(e.target as HTMLElement).matches?.('button')) { e.preventDefault(); void this.startDig(); } if (k.startsWith('arrow') || k === ' ') { if (!(e.target as HTMLElement).matches?.('button')) e.preventDefault(); } }); addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
    window.aureo ??= {}; window.aureo.back = () => this.back();
  }
  /** Todo lo que se toca suena. Cada pantalla solo dice, si hace falta, un matiz con `data-snd`. */
  private uiSounds() {
    const A = this.audio, R = this.hud.root; addEventListener('pointerdown', () => A.unlock(), true);
    R.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest?.<HTMLElement>('button,a,[role=switch]'); if (!b || b.closest('#boot,#debug')) return; const s = b.dataset.snd as UiSound | 'no' | undefined; if (s === 'no') return;
      if (s) A.ui(s); else if (b.getAttribute('role') === 'switch') A.ui(b.getAttribute('aria-checked') === 'true' ? 'off' : 'on'); else if (b.parentElement?.matches('.seg,.pick')) A.ui('tab', [...b.parentElement.children].indexOf(b)); else A.ui(b.classList.contains('big') && !b.classList.contains('dark') ? 'ok' : 'tap');
    }, true);
    let last = NaN; R.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.type !== 'range') return; const v = +i.value; if (v !== last) { last = v; A.ui('step', v); } }, true);
  }
  /** Botón «atrás» (Android) y Escape. Devuelve false si no queda nada que cerrar. */
  back(): boolean { if (this.pages.back()) return true; if (this.tutorial) return this.tutorial.back(); if (this.mode === 'reveal') { void this.afterReveal(); return true; } if (this.mode === 'detector' || this.mode === 'dig') { void this.toMap(); return true; } return false; }
}
/** Color de cada rareza: pátinas y esmaltes, no luces de neón. */
export const RCOL = ['#b9b6a4', '#86b48a', '#64abc4', '#b08bd0', '#e2a63f', '#e0704a', '#f3e2a4'];
void RARITY;
