/** Controlador del juego: une posición, sensores, señal, excavación, colección y guardado. La lógica vive en core/. */
import { Quaternion } from 'three';
import { GameAudio, type UiSound } from './audio/audio';
import { Beeper } from './core/beeper';
import { Detector, LocalAnchor, SkyGate, anchorRange, type SkyState } from './core/detector';
import { Explored } from './core/explored';
import { clock } from './core/clock';
import { HERE, HOME, dist, distLL, toLL, toXY, type LatLon, type XY } from './core/geo';
import { World } from './core/world';
import { Field, CHEST_R } from './core/field';
import * as vault from './core/vault';
import { rigOf } from './data/rigs';
import { Relics, ZONE_R, loadRelics, type Relic } from './data/relics';
import { ShowView, type Show } from './render/showView';
import { GpsFilter } from './core/gpsFilter';
import { RARITY } from './core/probability';
import { GIFT, SaveStore, fresh, tally, worth, type OwnTreasure, type Save } from './core/save';
import { PLACE_NAME, type Place, type Treasure } from './core/treasures';
import { TileStore } from './map/store';
import { Catalog, type Draw } from './data/catalog';
import { Countries } from './data/origins';
import { DEMO, TOKENS } from './data/tokens';
import type { Coin } from './data/types';
import { isPhone, env, nativeInfo } from './platform/env';
import { Haptics } from './platform/haptics';
import { NativeLocation, SimLocation, WebLocation, geoPermission, type GeoFix, type LocError, type LocationSource } from './platform/location';
import { Orientation, pitchOf, yawOf } from './platform/orientation';
import { backend, persistStorage } from './platform/storage';
import { CameraTracker, GyroTracker, NativeTracker, SimTracker, TouchTracker, type Tracker } from './platform/tracking';
import { ArMode } from './ar/mode';
import { WebXRTracker } from './ar/xr';
import { CameraFeed, LENS } from './platform/camera';
import { keepAwake } from './platform/wake';
import { CoinView } from './render/coinView';
import { DetectorView } from './render/detectorView';
import { DigView, type Loot } from './render/digView';
import { Engine, type View } from './render/engine';
import { MapView, type Zone } from './render/mapView';
import { Hud, type DetInfo } from './ui/hud';
import { Pages } from './ui/pages';
import { Tutorial } from './ui/tutorial';
export type Mode = 'boot' | 'map' | 'detector' | 'dig' | 'reveal';
export interface Target extends Treasure { demo?: boolean; }
/** Lo que se acaba de desenterrar: una moneda, un tesoro histórico o un cofre con sus monedas. */
export interface Found { t: Target; coin: Coin | null; relic?: Relic; chest?: { level: number; coins: Coin[]; /** claves con las que se han guardado */ keys: string[]; fresh: boolean[]; shown: number; ready: boolean }; first: boolean; /** se ha sumado a la colección */ added?: boolean; }
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
export class App {
  readonly engine: Engine = new Engine($('#gl'), () => [this.map, this.det, this.dig, this.coin, this.showcase].filter(Boolean)); readonly audio = new GameAudio(); readonly haptics = new Haptics(); readonly ori = new Orientation(); readonly gps = new GpsFilter(); readonly explored = new Explored(); readonly tiles: TileStore; readonly countries = new Countries();
  cat!: Catalog; relics!: Relics; world!: World; field!: Field; store!: SaveStore; map: MapView; det: DetectorView; dig: DigView; coin: CoinView; showcase: ShowView; hud: Hud; pages: Pages; tutorial: Tutorial | null = null;
  /** Siempre cierto en el juego de verdad; falso solo en las pruebas automáticas. */ real = !env.forceTest; /** Con GPS y sensores se sale a buscar; en un ordenador se ve el mapa y la colección. */ phone = isPhone() || env.forceTest || env.trial; mode: Mode = 'boot'; sim: SimLocation | null = null; private loc!: LocationSource; locState: 'off' | 'waiting' | 'ok' | LocError = 'off'; oriOk = false; camDenied = false;
  tracker: Tracker | null = null; /** modo de realidad aumentada, creado la primera vez que se usa */ ar: ArMode | null = null; /** sin sensores: el detector se mueve con el dedo */ touch = false; readonly detector = new Detector(); readonly anchor = new LocalAnchor(); readonly sky = new SkyGate(); skyState: SkyState = 'idle';
  player: XY | null = null; near: Target[] = []; nearest: { t: Target; d: number } | null = null; digTarget: Target | null = null; current: Found | null = null; demo: Target | null = null; demoAnchored = false;
  private readonly beeper = new Beeper(); private pulseId: ReturnType<typeof setInterval> | null = null; private sensed = 0; private stall = .03; private aim = 0; private info: DetInfo | null = null; private lastScan = 0; private holdDig = 0; private lastPos: XY | null = null; private exT = 0; private metersAcc = 0; private anchoredAt = 0; private secs = 0; keys = new Set<string>(); private base: string; xrOk = false; private trackerBusy = false; private digLoading = false; private viewerBack: View | null = null; private ready = false;
  constructor() {
    this.base = import.meta.env.BASE_URL; const e = this.engine; this.tiles = new TileStore(this.base); this.map = new MapView(e.gl, $('#labels'), this.tiles); this.det = new DetectorView(e.gl); this.coin = new CoinView(e.gl); this.showcase = new ShowView(e.gl);
    this.dig = new DigView(e.gl, { onScrape: (s, m) => this.audio.scrape(s, m), onSlide: r => this.audio.slides(r), onGlimpse: () => { this.audio.metal(); this.haptics.metal(); this.tutorial?.on('glimpse'); }, onExposure: () => {}, onReady: () => { this.haptics.ready(); this.hud.digReady(true); this.tutorial?.on('ready'); }, onLift: () => this.claim(), onLifted: () => this.reveal(), onDirty: () => this.saveDig(), onHinge: v => { this.audio.hinge(v * 2.4); this.haptics.hinge(v); }, onLid: k => this.lid(k) });
    this.hud = new Hud(this); this.pages = new Pages(this); e.onFrame = (dt, t) => this.tick(dt, t); addEventListener('resize', () => e.resize()); new ResizeObserver(() => e.resize()).observe($('#stage')); e.resize(); this.input();
    document.addEventListener('visibilitychange', () => this.visibility()); addEventListener('pagehide', () => { if (this.ready) { this.saveDig(true); this.store.flush(); } });
  }
  get d() { return this.store.data; } get settings() { return this.d.settings; } get test() { return !this.real; } /** buscando sobre la imagen real */ get inAr() { return !!this.ar?.tracker; }
  /** El GPS dice que estás fuera del terreno de juego. */ get away() { return !!this.player && !!this.world && !this.world.covers(toLL(this.player)); }
  /** Dónde está el jugador, en grados. */ get here(): LatLon | null { return this.player ? toLL(this.player) : null; }
  /** Sorteo de monedas que se aplica donde está el jugador: el de las fichas y el de los tesoros. */ get draw(): Draw { const p = this.here; return this.cat.at(p, p ? this.isoAt(p) : null); }
  isoAt(p: LatLon): string | null { return this.world?.covers(p) ? 'ES' : this.countries.at(p); }
  coinOf(id: string): Coin | undefined { return this.cat.get(id) ?? TOKENS.find(t => t.id === id); }
  // ------------------------------------------------------------------ arranque
  async boot(progress: (p: number) => void) {
    progress(.04); const fonts = Promise.all([document.fonts.load('400 20px Forum', 'THE COIN Á 123'), document.fonts.load('700 20px "Figtree Variable"', 'The Coin á')]).catch(() => {}); const cat = Catalog.load(this.base).then(c => { this.cat = c; progress(.35); }), rel = loadRelics(this.base).then(r => { this.relics = r; }); this.store = new SaveStore(backend(), this.slot()); this.store.onError = () => this.hud.toast('No se ha podido guardar: el almacenamiento está lleno o bloqueado.'); await Promise.all([fonts, cat, rel, this.store.load(), WebXRTracker.available().then(x => { this.xrOk = x && !env.native; })]); progress(.5);
    this.sow(); this.explored.load(this.d.explored); await this.map.load(p => progress(.5 + p * .46)); this.map.theme(); this.map.explored = this.explored; this.map.onNet = () => this.hud.net(); this.zones(); this.applySettings(); this.pages.refresh(); progress(1); this.ready = true;
  }
  /** La partida normal, la de prueba y la de depuración nunca se mezclan. */ slot() { return env.trial ? 'aureo-ensayo' : env.debug ? 'aureo-depuracion' : this.real ? 'aureo' : 'aureo-prueba'; }
  applySettings() { const s = this.settings, rm = s.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches; this.audio.setVolume(s.sound); this.audio.ambient(s.music); this.haptics.on = s.haptics; this.haptics.thumb?.enable(s.haptics && (this.engine.view === this.det || this.engine.view === this.dig)); this.engine.quality = s.quality; this.engine.resize(); this.dig.reduceMotion = this.coin.reduceMotion = this.showcase.reduceMotion = rm; this.map.showExplored = this.d.ui.showExplored; this.map.showZones = this.d.ui.showZones; this.equip(); }
  /** El detector equipado: su aspecto y su timbre. */ equip() { const id = vault.ownsRig(this.d, this.d.rig) ? this.d.rig : 'clasico'; this.audio.voice = rigOf(id).v; void this.det.setRig(id); }
  /** Primer gesto del jugador: desbloquea el sonido y entra. */
  async begin() {
    this.audio.unlock(); void persistStorage(); this.engine.set(this.map); this.engine.start(); this.mode = 'map'; this.hud.show('map'); this.map.setPlayer(null, 0, null); this.map.jump(this.d.ui.last ?? HOME, 1500);
    if ((import.meta.env.DEV && this.test) || env.trial) this.startSim(); else if (this.phone) { this.loc = env.native ? new NativeLocation() : new WebLocation(); if (await geoPermission() === 'granted') this.startLocation(); if (env.native || !Orientation.asks) this.oriOk = true; /* escuchar no pide nada: si llegan datos, no hace falta preguntar */ this.ori.start(); void this.ori.ready(4000).then(ok => { this.oriOk ||= ok; }); }
    if (!this.d.tutorial) this.startTutorial(); else { if (this.gift()) this.hud.toast('La moneda del tutorial ya está en tu colección.', 5200); this.afterStart(); }
  }
  /** La moneda del tutorial es del jugador, una vez por partida. A quien ya lo hizo antes de esta versión se le debía. */
  private gift(): boolean { const D = this.d; if (GIFT in D.finds) return false; D.finds[GIFT] = { c: DEMO, t: Date.now(), p: 'el tutorial' }; D.stats.best ??= DEMO; void this.store.commit(); this.pages.refresh(); return true; }
  afterStart() { setTimeout(() => this.warm(), 1800); if (this.d.dig) this.hud.refreshMap(); if (!this.phone) this.pages.needPhone(); else if (this.locState === 'off' && this.real) this.pages.askLocation(() => this.startLocation()); this.watch(); }
  /** Compila los materiales del detector mientras se mira el mapa. Solo si el móvil sabe hacerlo sin detenerse. */
  private warm() { const g = this.engine.gl; if (this.mode === 'map' && !document.hidden && g.extensions.has('KHR_parallel_shader_compile')) void g.compileAsync(this.det.scene, this.det.cam).catch(() => {}); }
  startTutorial() { this.tutorial?.end(); this.tutorial = new Tutorial(this, () => { this.tutorial = null; this.demo = null; document.querySelector('#ui')!.classList.remove('withtut'); if (!this.d.tutorial) { this.d.tutorial = true; void this.store.commit(); } void this.toMap(); this.afterStart(); }); }
  private startSim(from?: LatLon) { HERE.set(from ?? this.simAt ?? (env.trial ? this.d.ui.last : null) ?? HOME); this.sim ??= new SimLocation({ x: 0, y: 0 }); this.loc = this.sim; this.startLocation(); }
  /** Las pruebas pueden empezar en otro sitio de España. */ simAt: LatLon | null = null;
  startLocation() { this.locState = 'waiting'; this.hud.refreshMap(); this.loc.start(f => this.onFix(f), e => { if (e === 'timeout' && this.locState === 'ok') return; this.locState = e; this.hud.refreshMap(); if (e === 'denied') this.pages.locationDenied(); }); }
  /** El marco de coordenadas nace donde está el jugador y lo acompaña en los viajes largos: siempre se mide cerca del origen. */
  private onFix(f: GeoFix) {
    const first = this.locState !== 'ok'; this.locState = 'ok'; if ((!this.gps.has || distLL(f, HERE) > 20000) && this.mode !== 'detector' && this.mode !== 'dig' && !this.sim) { HERE.set(f); this.gps.reset(); this.lastPos = null; this.player = null; this.anchor.clear(); this.lastScan = 0; }
    this.gps.push({ ...toXY(f), acc: f.acc, t: f.t, speed: f.speed ?? null }); const p = this.gps.position(Date.now()); if (!p) return; const g = toLL(p); this.world.follow(g); if (!this.d.ui.last || distLL(this.d.ui.last, g) > 3000) this.d.ui.last = { lat: +g.lat.toFixed(2), lon: +g.lon.toFixed(2) };
    if (first) { this.player = p; this.map.setPlayer(g, this.gps.acc, null); if (this.mode === 'map') this.map.recenter(); if (this.away && !this.test) { void this.countries.load(this.base).catch(() => {}); this.pages.outside(); } this.hud.refreshMap(); }
  }
  retryLocation() { this.loc.stop(); this.startLocation(); }
  private visibility() { if (!this.ready) return; if (document.hidden) { this.saveDig(true); this.saveExplored(); this.store.flush(); this.audio.suspend(); this.loc?.stop(); this.haptics.stop(); this.ori.stop(); if (this.mode === 'detector' && this.tracker && this.tracker.kind !== 'prueba') this.toMap(); } else { this.audio.resume(); if (this.real && this.oriOk && (this.mode === 'map' || this.mode === 'detector')) this.ori.start(); if (this.locState === 'ok' || this.locState === 'waiting') this.startLocation(); this.map.theme(); } }
  // ------------------------------------------------------------------ bucle
  private tick(dt: number, t: number) {
    const now = Date.now(); if ((import.meta.env.DEV || env.trial) && this.sim && !this.pages.open) this.simMove(dt); if (t - this.watchT > 2) { this.watchT = t; this.watch(); } const p = this.gps.position(now), q = this.gps.quality(now);
    if (p) { this.player = p; if (this.lastPos) { const s = dist(p, this.lastPos); if (s > .4 && s < 30) { this.metersAcc += s; this.lastPos = p; } else if (s >= 30) this.lastPos = p; } else this.lastPos = p; if (q !== 'lost' && this.gps.acc < 40 && !this.demo && this.world.covers(toLL(p)) && this.explored.visit(toLL(p)) && t - this.exT > 6) { this.exT = t; this.saveExplored(); } }
    this.secs += dt; if (this.secs > 10) { this.d.stats.seconds += this.secs; this.d.stats.meters += this.metersAcc; this.secs = this.metersAcc = 0; if (this.mode !== 'dig') this.store.touch(2000); }
    if (this.mode === 'map') { const h = this.real ? (this.oriOk && this.ori.has ? this.ori.heading : null) : this.simHeading(); this.map.setPlayer(p ? toLL(p) : null, this.gps.acc, h); this.hud.tickMap(q); } else if (this.mode === 'detector') { this.sense(); if (this.info) this.hud.tickDetector(this.info, dt); } else if (this.mode === 'reveal') this.hud.tickChest(); this.tutorial?.tick(dt); this.pages.debug?.tick(t);
  }
  private simHeading() { const v = this.sim!; return Math.hypot(v.vx, v.vy) > .3 ? Math.atan2(v.vx, v.vy) : this.tracker?.kind === 'prueba' ? -(this.tracker as SimTracker).yaw : 0; }
  /** Solo en las pruebas automáticas: en el juego se camina de verdad. */
  private simMove(dt: number) {
    const K = this.keys, x = (K.has('d') || K.has('arrowright') ? 1 : 0) - (K.has('a') || K.has('arrowleft') ? 1 : 0), y = (K.has('w') || K.has('arrowup') ? 1 : 0) - (K.has('s') || K.has('arrowdown') ? 1 : 0), l = Math.hypot(x, y); if (this.mode !== 'map' && this.mode !== 'detector') return;
    const run = K.has('shift') || (this.mode === 'map' && l > .9 && this.map.dist > 900) ? 6 : 1, v = l > .05 ? Math.min(1, l) * (this.mode === 'map' ? 4.2 : 1.35) * run : 0, a = this.mode === 'map' ? this.map.az : -(this.tracker as SimTracker | null ?? { yaw: 0 }).yaw, ux = l ? x / l : 0, uy = l ? y / l : 0, dx = (Math.cos(a) * ux + Math.sin(a) * uy) * v * dt, dy = (-Math.sin(a) * ux + Math.cos(a) * uy) * v * dt; const s = this.sim!; const n = { x: s.pos.x + dx, y: s.pos.y + dy }; if (this.world.covers(toLL(n))) { s.move(dx, dy, dt); if (this.tracker && this.mode === 'detector') { this.tracker.x += dx; this.tracker.z -= dy; } } if (v && this.mode === 'map') this.map.follow = true;
  }
  isClaimed = (id: string): number | undefined => this.d.finds[id]?.t;
  /** Tesoros vivos alrededor. Nunca se muestran en el mapa. Los escondites propios se guardan en la partida, en pausa hasta la versión en línea. */
  scan(p: XY, r = 95): Target[] { return [...this.world.near(p, r, this.d.cells, this.isClaimed, clock.now()), ...this.field.near(toLL(p), p, r)]; }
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
    const T = this.tracker; if (!T) return; if (T instanceof CameraTracker && !this.inAr) T.rate = [15, 24, 30][this.engine.tier]!; T.update(dt); const AR = this.ar?.tracker ? this.ar : null; if (AR) AR.tick(dt, this.quiet, this.gps.walking(now)); this.det.setPose(T.x, T.y, T.z, this.q.copy(T.q)); this.det.solve(dt); const pitch = pitchOf(T.q), prev = this.skyState, valid = T.state === 'ok'; if (!!T.blind !== this.blind) { this.blind = !!T.blind; this.lights(T); } this.skyState = this.sky.update(pitch); if (prev !== this.skyState && (prev === 'off' || this.skyState === 'off')) { this.audio.power(this.skyState !== 'off'); this.haptics.tap(); }
    this.aim = this.skyState === 'search' && valid ? this.aim + dt : 0; if (AR) this.settleAr(AR, dt, t);
    let far = Infinity; if (this.demo) { this.near = [this.demo]; far = 3; if (!this.demoAnchored && this.skyState === 'search' && valid) { const y = yawOf(T.q); this.anchor.bring(this.demo.id, { x: T.x, z: T.z }, -y + .75, 60); this.demoAnchored = true; this.anchoredAt = t; } this.nearest = { t: this.demo, d: 3 }; }
    else if (this.player) {
      const P = this.player; if (t - this.lastScan > .4) { this.lastScan = t; this.near = this.scan(P); if (AR) this.quiet = this.world.quiet(P, this.gps.acc); const n = this.near.map(x => ({ t: x, d: dist(x, P) })).sort((a, b) => a.d - b.d); this.nearest = n[0] ?? null; for (const a of this.anchor.list) { const e = n.find(x => x.t.id === a.id); if (!e || e.d > 40 + this.gps.acc) this.anchor.drop(a.id); } }
      if (this.nearest) {
        far = this.nearest.d = dist(this.nearest.t, P); const id = this.nearest.t.id, lim = this.sim ? 8 : anchorRange(this.gps.acc);
        // Con seguimiento métrico se puede fijar sobre la marcha; con el resto hay que estar parado, o casi, y apuntando al suelo un instante.
        const still = this.sim || T.metric || !this.gps.walking(now) || (this.aim > 1 && this.gps.speed < .8);
        if (far < lim && !this.anchor.get(id) && this.aim > 0 && still && this.anchor.list.length < 3) { const head = this.sim ? 0 : this.ori.heading !== null ? this.ori.heading + yawOf(T.q) : 0; this.anchor.anchor(id, this.nearest.t, P, { x: T.x, z: T.z }, T.reach, head, this.nearest.t.seed, !this.sim && far < Math.max(this.gps.acc, 4) ? -yawOf(T.q) : null); this.anchoredAt = t; if (AR && !this.place(AR, id)) this.anchor.drop(id); } if (this.anchor.get(id)) far = valid ? Math.min(far, 6) : Infinity;
      }
      if (this.gps.quality(now) === 'lost' && !this.anchor.list.length) far = Infinity;
    }
    // Sobre la imagen real solo se busca donde hay arena: ni en paredes, ni en calzadas, ni donde se ha perdido el suelo
    const list = AR ? this.anchor.list.filter(a => AR.sense.map.valid(a.x, a.z)) : this.anchor.list, r = this.detector.update(this.det.coil, list, far, this.skyState, valid, dt); this.det.active = this.skyState !== 'off';
    // Se programa por delante lo que tarda en volver a tocarnos el turno: un fotograma atascado no se come ningún pitido.
    { const c = this.audio.clock, k = c ?? performance.now() / 1000, lag = c === null ? 0 : this.audio.latency; for (const b of this.beeper.plan(k, Math.min(.22, Math.max(.03, this.stall * 1.6)), this.skyState === 'off' ? 0 : r.s, r.centred && this.skyState === 'search')) { this.audio.beep(b.at, b.s, b.on, b.alt); this.haptics.beep(b.s, b.on, (b.at - k + lag) * 1000); this.beeps++; } }
    if (r.locked && r.target) { const g = this.near.find(x => x.id === r.target); if (g && this.digTarget?.id !== g.id) { this.digTarget = g; this.audio.lock(); this.haptics.lock(); this.hud.offerDig(true); this.tutorial?.on('lock'); } this.holdDig = 5; } else if (this.digTarget && ((this.holdDig -= dt) <= 0 || r.near < .22)) { this.digTarget = null; this.hud.offerDig(false); }
    this.info = { sky: this.skyState, tracker: T, gps: this.gps.quality(now), moving: this.gps.walking(now) && !this.sim, pitch, anchored: !!this.anchor.list.length, waited: this.anchor.list.length ? t - this.anchoredAt : 0, ar: AR ? AR.hint(dt, this.skyState === 'off') : '' };
  }
  private blind = false; private badAt = new Map<string, number>(); /** el mapa dice que aquí no pasan coches (plaza, parque, calle peatonal) */ private quiet = false;
  /** Pone el objetivo en suelo pisable de verdad, lo más cerca posible de donde caía. Sin cambiar de moneda. false = aún no se ve ninguno. */
  private place(AR: ArMode, id: string): boolean { const a = this.anchor.get(id), T = this.tracker!; if (!a) return false; let p = AR.sense.map.place(a.x, a.z, 2.8); if (!p || Math.hypot(p.x - T.x, p.z - T.z) > T.reach + 1.2) p = AR.sense.map.place(T.x - Math.sin(yawOf(T.q)) * 1.1, T.z - Math.cos(yawOf(T.q)) * 1.1, 1.6); if (!p) return false; a.x = p.x; a.z = p.z; AR.xr?.pin(id, p.x, p.z); return true; }
  /** Una vez fijado, el objetivo no se mueve; salvo que se compruebe, de forma sostenida, que ahí no se puede excavar. */
  private settleAr(AR: ArMode, dt: number, t: number) { const m = AR.sense.map; for (const a of this.anchor.list) { const b = m.refused(a.x, a.z) ? (this.badAt.get(a.id) ?? 0) + dt : 0; this.badAt.set(a.id, b); if (b > 1.6 && this.digTarget?.id !== a.id) { this.badAt.set(a.id, 0); if (this.place(AR, a.id)) this.anchoredAt = t; else this.anchor.drop(a.id); } } if (AR.xr) AR.xr.onAnchor = (id, x, z) => { const a = this.anchor.get(id); if (a) { a.x = x; a.z = z; } }; }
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
      this.demo = demo ?? null; this.demoAnchored = false; if (this.real && !this.oriOk && !this.touch) await this.ori.request(); const T = await this.makeTracker(!!demo); if (!T) return; this.tracker = T; this.blind = false; this.anchor.clear(); this.detector.reset(); this.digTarget = null; this.sky.state = 'idle'; this.near = []; this.nearest = null; this.lastScan = 0; T.onEnd = () => { if (this.mode === 'detector') { this.hud.toast('Se ha cerrado el seguimiento espacial.'); this.toMap(); } };
      await this.veil(async () => { this.audio.setDuck(.25); if (T.kind !== 'webxr') this.view(this.det); this.mode = 'detector'; this.det.enter(); this.hud.show('detector'); this.hud.offerDig(false); this.startSense(); }); if (this.settings.keepAwake) void keepAwake(true); this.tutorial?.on('detector');
    } finally { this.trackerBusy = false; }
  }
  /** ¿Llegan datos de movimiento? Tener permiso no basta: un ordenador lo concede y no envía nada. */
  private async hasMotion() { const ok = await this.ori.ready(this.oriOk ? 5000 : 3500); this.oriOk = ok; return ok; }
  /** Elige el mejor seguimiento disponible y baja un escalón si uno falla o se deniega. */
  private async makeTracker(demo: boolean): Promise<Tracker | null> {
    if (this.test) { const s = this.tracker?.kind === 'prueba' ? this.tracker as SimTracker : new SimTracker(); await s.start(); s.x = s.z = 0; s.pitch = -.74; return s; }
    if (this.touch && !demo) { const t = new TouchTracker(); await t.start(); return t; }
    if (!await this.hasMotion()) { if (demo) { const s = new SimTracker(); await s.start(); s.pitch = -.74; return s; } this.pages.noSensors(); return null; } if (this.settings.view === 'ra' && !demo) { const t = await this.startAr(); if (t !== undefined) return t; } this.ori.calib = this.settings.calib;
    const want = this.settings.track, ni = nativeInfo(); this.ori.start(); this.ori.recenter(); if (!demo && this.settings.precise) {
      if (env.native && ni?.arcore === 'yes' && want !== 'giro' && want !== 'camara') try { const t = new NativeTracker(this.ori); await t.start(); return t; } catch { this.hud.toast('ARCore no está disponible ahora. Uso la cámara como alternativa.'); }
      if (want === 'webxr' && this.xrOk) try { const t = new WebXRTracker(this.engine, document.querySelector('#stage')!); this.view(this.det); (this.det as any).xr = true; await t.start(); return t; } catch { (this.det as any).xr = false; this.hud.toast('El navegador no ha podido abrir la realidad aumentada.'); }
      if (want !== 'giro' && CameraTracker.available() && !this.camDenied) { const ok = this.d.ui.camExplained || this.d.ui.arExplained || await this.pages.explainCamera(); if (ok) { this.d.ui.camExplained = true; const t = new CameraTracker(this.ori); try { await t.start(); return t; } catch { t.stop(); this.camDenied = true; this.hud.toast('Sin cámara: el barrido usará solo la orientación del móvil.'); } } else this.camDenied = true; }
    }
    const g = new GyroTracker(this.ori); await g.start(); return g;
  }
  /** Realidad aumentada. undefined = seguir con el modo clásico; null = no entrar. */
  private async startAr(): Promise<Tracker | null | undefined> {
    if (!CameraFeed.available() && !this.xrOk) { this.pages.arFail('Este navegador no da acceso a la cámara.'); return null; } if (!this.d.ui.arExplained) { if (!await this.pages.explainAr()) return null; this.d.ui.arExplained = true; this.store.touch(); }
    const S = this.settings, lens = S.lens ??= { ...LENS }; this.ori.calib = { pitch: 0 }; this.ori.start(); this.ori.recenter(); this.ar ??= new ArMode(this.engine, this.det, this.ori, lens, this.base);
    try { return await this.ar.start(S.arEngine, this.xrOk, document.querySelector('#stage')!, () => { S.lens = { k: +lens.k.toFixed(4), lag: Math.round(lens.lag) }; this.store.touch(3000); }, () => this.view(this.det)); } catch (e) { this.ar.stop(); const n = (e as DOMException).name; this.pages.arFail(n === 'NotAllowedError' ? 'Falta el permiso de la cámara.' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No se ha encontrado la cámara trasera.' : n === 'NotReadableError' ? 'Otra aplicación está usando la cámara.' : 'La cámara no ha respondido.', n === 'NotAllowedError'); return null; }
  }
  /** Cambia de vista sin salir de la exploración. */ async switchView() { if (this.trackerBusy || this.mode !== 'detector') return; const ar = !this.inAr; this.setView(ar ? 'ra' : 'clasico'); await this.toMap(); await this.toDetector(); /* dijo que ahora no: sigue donde estaba */ if (ar && !this.d.ui.arExplained) { this.setView('clasico'); await this.toDetector(); } }
  setView(v: 'clasico' | 'ra') { this.settings.view = v; void this.store.commit(); this.hud.refreshMap(); }
  private dropTracker() { this.stopSense(); this.tracker?.stop(); if (this.ar?.tracker) this.ar.stop(); (this.det as any).xr = false; if (!this.test) this.tracker = null; void keepAwake(false); this.haptics.stop(); }
  toMap() { this.saveDig(true); this.dropTracker(); this.digLoading = false; this.demo = null; const go = () => { this.dig.unload(); this.audio.scrape(0, 0); this.audio.slides(0); this.audio.setDuck(.8); this.view(this.map); this.mode = 'map'; if (this.real && this.oriOk && !document.hidden) this.ori.start(); this.map.theme(); this.hud.show('map'); this.hud.refreshMap(); if (this.map.follow) this.map.recenter(); this.tutorial?.on('map'); }; if (this.mode === 'map' || this.mode === 'boot') { go(); return Promise.resolve(); } return this.veil(go); }
  // ------------------------------------------------------------------ excavación
  async startDig(t?: Target) {
    const g = t ?? this.digTarget; if (!g || this.digLoading) return; const D = this.d, sv = D.dig?.tid === g.id ? D.dig : null; let cur: Found, loot: Loot, coin = sv?.coin ?? g.coin;
    if (g.kind === 'tesoro') { const r = this.relics.get(g.id.slice(2)); if (!r || r.id in D.relics) return; cur = { t: g, coin: null, relic: r, first: true }; loot = { relic: { id: r.id, spec: r.spec, max: r.max } }; }
    else if (g.kind === 'cofre') { if (!D.chest.at || g.id !== vault.chestId(D)) return; const level = sv ? +sv.coin || 0 : Math.max(0, vault.level(this.wealth.historic)), d = this.cat.at(D.chest.at, 'ES'), coins = vault.chestCoins(D, level, u => this.cat.pick(u, d)).map(id => this.cat.get(id)!); coin = String(level); cur = { t: g, coin: null, chest: { level, coins, keys: [], fresh: [], shown: -1, ready: false }, first: false }; loot = { chest: { level, seed: g.seed } }; }
    else { /* una excavación a medias conserva su moneda aunque cambie el sorteo */ const c = this.coinOf(coin); if (!c) return; cur = { t: g, coin: c, first: false }; loot = { coin: c }; }
    this.digLoading = true; this.audio.unlock(); if (!g.demo && !sv) { D.dig = { tid: g.id, coin, seed: g.seed, place: g.place, at: Date.now(), ...(g.kind ? { kind: g.kind } : {}), ...(g.own ? { own: true } : {}), ...(g.note ? { note: g.note } : {}) }; void this.store.commit(); }
    this.current = cur; this.hud.offerDig(false); try { await this.veil(async () => { this.dropTracker(); this.ori.stop(); this.audio.setDuck(.12); await this.dig.load(loot, g.seed, sv?.sand); this.view(this.dig); this.mode = 'dig'; this.hud.show('dig'); this.hud.digReady(this.dig.ready); }); } finally { this.digLoading = false; } if (this.settings.keepAwake) void keepAwake(true); this.tutorial?.on('dig');
    if (cur.chest) void this.dig.fill(cur.chest.coins, g.seed).then(() => { cur.chest!.ready = true; }, () => { cur.chest!.ready = true; });
  }
  resumeDig() { const p = this.d.dig; if (p) void this.startDig({ id: p.tid, coin: p.coin, seed: p.seed, place: (p.place ?? 0) as Place, x: 0, y: 0, ...(p.kind ? { kind: p.kind } : {}), ...(p.own ? { own: true } : {}), ...(p.note ? { note: p.note } : {}) }); }
  private saveDig(sync = false) { if (this.mode !== 'dig' || !this.current || this.current.t.demo || this.dig.phase !== 'dig' || !this.d.dig || this.d.dig.tid !== this.current.t.id) return; this.d.dig.sand = this.dig.sand.serialize(); if (!sync) this.store.touch(600); else this.store.touch(0); }
  private saveExplored() { if (this.demo) return; this.d.explored = this.explored.save(); this.store.touch(1200); }
  private sow() { this.world = new World(this.tiles, this.d.seed, p => { const d = this.cat.at(p, 'ES'); return u => this.cat.pick(u, d); }); this.world.hold = id => !!this.anchor.get(id); this.field = new Field(this.world, this.relics.list, () => this.d); }
  /** Sustituye la partida en caliente (al importar) y vuelve a sembrar el terreno con su semilla. */
  replaceSave(d: Save) { this.store.data = d; this.sow(); this.explored.load(d.explored); this.zones(); this.applySettings(); this.pages.refresh(); this.hud.refreshMap(); void this.store.commit(); }
  async wipe() { const s = fresh(); this.replaceSave(s); await this.store.commit(); this.ready = false; location.reload(); }
  clearExplored() { this.explored.clear(); this.d.explored = {}; void this.store.commit(); }
  /** El hallazgo se anota en el instante en que se levanta: si la aplicación se cierra aquí, ya es del jugador y no puede repetirse. */
  private claim() {
    const c = this.current; if (!c) return; this.audio.slides(0); this.audio.pour(); this.haptics.lift(); this.hud.digReady(false); this.tutorial?.on('lift'); const now = clock.now(), D = this.d, demo = !!c.t.demo, key = demo ? GIFT : c.t.id, where = demo ? 'el tutorial' : PLACE_NAME[c.t.place] ?? 'un lugar público', best = (k: Coin) => { const b = D.stats.best ? this.coinOf(D.stats.best) : null; if (!b || this.cat.p(k.id) < this.cat.p(b.id)) D.stats.best = k.id; };
    if (demo) D.tutorial = true; else D.dig = null; if (!demo || !(key in D.finds)) D.stats.digs++;
    if (c.relic) { this.audio.metal(1); if (!(c.relic.id in D.relics)) { D.relics[c.relic.id] = { t: now }; c.added = true; } this.zones(); }
    else if (c.chest) { this.audio.lid('shut'); const T = tally(D), had = new Set(T.keys()); c.chest.fresh = c.chest.coins.map(k => { const f = !had.has(k.id); had.add(k.id); return f; }); c.chest.keys = vault.collectChest(D, c.chest.coins.map(k => k.id), 'un cofre', now); c.added = true; c.chest.coins.forEach(best); this.zones(); }
    else if (c.coin) { this.audio.ring(c.coin.dm, .7); if (c.t.own) { const o = D.own.find(o => o.id === c.t.id); if (o) o.found = now; } else if (!(key in D.finds)) { c.first = !tally(D).has(c.coin.id); c.added = true; D.finds[key] = { c: c.coin.id, t: now, p: where }; best(c.coin); } }
    void this.store.commit(); this.pages.refresh();
  }
  private reveal() {
    const c = this.current; if (!c) return; this.mode = 'reveal'; const r = c.relic?.r ?? c.coin?.r ?? 0; if (c.chest) { this.hud.chestLid(); return; } if (c.coin) this.audio.ring(c.coin.dm); this.audio.reveal(c.t.own ? 1 : r); this.haptics.reveal(r); this.dig.celebrate(c.t.own ? 1 : r, RCOL[r]!); if (c.relic) this.hud.revealRelic(c); else this.hud.reveal(c as Found & { coin: Coin }); this.tutorial?.on('reveal'); }
  // ------------------------------------------------------------------ cofre abierto
  private lid(k: 'lock' | 'shut' | 'open') { this.audio.lid(k); this.haptics.lid(k); if (k === 'open' && this.current?.chest) this.audio.hoard(this.current.chest.coins.length); }
  /** Saca la siguiente moneda del cofre; cuando no quedan, el resumen. */
  nextCoin() {
    const c = this.current, k = c?.chest; if (!k || this.mode !== 'reveal' || !this.dig.opened || !k.ready || performance.now() - this.coinAt < 260) return; this.coinAt = performance.now(); const i = this.dig.take(); if (i < 0 || !k.coins[i]) { this.chestDone(); return; } k.shown = i; const m = k.coins[i]!; this.audio.ring(m.dm, .8); if (m.r >= 3 || k.fresh[i]) this.audio.reveal(m.r); this.haptics.reveal(m.r); this.hud.chestCoin(c!, i);
  } private coinAt = 0;
  chestDone() { const c = this.current; if (!c?.chest || this.mode !== 'reveal') return; this.dig.finish(); this.audio.coins(c.chest.coins.length); this.hud.chestSummary(c); }
  // ------------------------------------------------------------------ patrimonio, zonas y cofre
  readonly prices: vault.Prices = { coin: id => { const c = this.cat.get(id); return c ? worth(c.e) : 0; }, relic: id => this.relics.get(id)?.v ?? 0 };
  /** Valor histórico, valor de lo que se conserva y saldo. */ get wealth() { return vault.wealth(this.d, this.prices); }
  get chestPhase() { return vault.chestPhase(this.d, this.wealth.historic, clock.now()); }
  zones() { const D = this.d, z: Zone[] = this.relics.list.map(r => ({ id: `r:${r.id}`, lat: r.lat, lon: r.lon, r: ZONE_R, kind: 'tesoro' as const, found: r.id in D.relics })), c = D.chest.at; if (c) z.push({ id: 'cofre', lat: c.zlat, lon: c.zlon, r: CHEST_R, kind: 'cofre' }); this.map.setZones(z); this.engine.wake(); }
  private watchT = 0;
  /** Cada par de segundos: ¿toca enterrar un cofre?, ¿ha llegado alguna oferta? */
  watch() {
    if (!this.ready || this.tutorial || !this.d.tutorial) return; const p = this.here; if (p && this.mode === 'map' && this.chestPhase.k === 'ready' && this.world.covers(p)) void this.field.bury(p).then(ok => { if (!ok) return; void this.store.commit(); this.zones(); this.hud.refreshMap(); this.hud.toast('Hay un cofre enterrado cerca. Tienes la zona en el mapa.', 5200); }); this.hud.badges();
  }
  /** El cofre espera donde se enterró. Si el jugador se ha ido lejos, puede pedir que la pista lo siga. */
  async moveChest() { const p = this.here, D = this.d; if (!p || !D.chest.at || !this.world.covers(p)) return; const was = D.chest.at; if (D.dig?.kind === 'cofre') D.dig = null; D.chest.at = null; const ok = await this.field.bury(p); if (!ok) { D.chest.at = was; this.hud.toast('No encuentro un sitio público cerca. Prueba dentro de un rato.'); } else this.hud.toast('Listo: el cofre está ahora por aquí.'); void this.store.commit(); this.zones(); this.hud.refreshMap(); }
  async afterReveal() { this.current = null; const n = this.d.dig; void n; if (this.tutorial) { this.tutorial.on('closed'); return; } this.dig.calm(); await this.toMap(); }
  async keepSearching() { this.current = null; this.dig.calm(); this.mode = 'map'; this.dig.unload(); await this.toDetector(); if ((this.mode as Mode) !== 'detector') await this.toMap(); }
  // ------------------------------------------------------------------ visor
  openViewer(c: Coin) { this.viewerBack ??= this.engine.view; this.engine.paused = false; this.view(this.coin); void this.coin.show(c, RCOL[c.r]!); }
  openShow(w: Show, tint: string) { this.viewerBack ??= this.engine.view; this.engine.paused = false; this.view(this.showcase); return this.showcase.show(w, tint); }
  closeViewer() { const b = this.viewerBack; this.viewerBack = null; if (b) this.view(b); }
  // ------------------------------------------------------------------ entrada
  private input() {
    const s = $('#surface'); let lx = 0, ly = 0, drag = -1; const at = (e: PointerEvent) => { const r = s.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const send = (type: 'down' | 'move' | 'up', e: PointerEvent) => { const [x, y] = at(e), v = this.engine.view; if (v === this.map) { this.map.pointer(type, e.pointerId, x, y); this.tapMap(type, e, x, y); } else if (v === this.coin) this.coin.pointer(type, e.pointerId, x, y, e.timeStamp); else if (v === this.showcase) this.showcase.pointer(type, e.pointerId, x, y, e.timeStamp); else if (v === this.dig && this.mode === 'reveal' && this.current?.chest && this.dig.opened) { if (type === 'down') this.nextCoin(); } else if (v === this.dig) this.dig.pointer(type, e.pointerId, x, y, e.timeStamp, e.pressure, Math.max(e.width, e.height)); else if (v === this.det && (this.tracker?.kind === 'prueba' || this.tracker?.kind === 'dedo' || this.ori.tiltOnly)) { if (type === 'down') { drag = e.pointerId; lx = x; ly = y; } else if (type === 'move' && drag === e.pointerId) { const k = 1.7 / Math.max(320, this.engine.h) * 1.35; if (this.tracker!.kind === 'prueba' || this.tracker!.kind === 'dedo') (this.tracker as SimTracker).look((x - lx) * k, (y - ly) * k); else this.ori.turn(-(x - lx) * k); lx = x; ly = y; } else if (type === 'up') drag = -1; } };
    s.addEventListener('pointerdown', e => { this.audio.unlock(); try { s.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ } send('down', e); if (this.engine.view === this.map) this.tutorial?.on('mapdrag'); });
    s.addEventListener('pointermove', e => { if (this.engine.view === this.dig && e.getCoalescedEvents) { const l = e.getCoalescedEvents(); if (l.length > 1) { for (const c of l) send('move', c); return; } } send('move', e); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) s.addEventListener(k, e => send('up', e)); s.addEventListener('contextmenu', e => e.preventDefault());
    this.haptics.thumb?.attach(s); this.uiSounds();
    s.addEventListener('wheel', e => { e.preventDefault(); const r = s.getBoundingClientRect(); if (this.engine.view === this.map) this.map.zoom(Math.exp(e.deltaY * .0012)); else if (this.engine.view === this.showcase) this.showcase.wheel(e.deltaY); else if (this.engine.view === this.coin) this.coin.wheel(e.deltaY, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches?.('input,textarea')) return; const k = e.key.toLowerCase(); this.keys.add(k); if (k === 'escape') this.back(); if ((k === ' ' || k === 'enter') && this.mode === 'detector' && this.digTarget && !(e.target as HTMLElement).matches?.('button')) { e.preventDefault(); void this.startDig(); } if (k.startsWith('arrow') || k === ' ') { if (!(e.target as HTMLElement).matches?.('button')) e.preventDefault(); } }); addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
    window.aureo ??= {}; window.aureo.back = () => this.back();
  }
  private mapTap = { x: 0, y: 0, t: 0, n: 0, m: 0 };
  /** Un toque limpio en el mapa abre la zona que haya debajo. */
  private tapMap(type: 'down' | 'move' | 'up', e: PointerEvent, x: number, y: number) { const T = this.mapTap; if (type === 'down') { T.n++; if (T.n === 1) { T.x = x; T.y = y; T.t = e.timeStamp; T.m = 0; } else T.m = 99; } else if (type === 'move') { if (T.n) T.m = Math.max(T.m, Math.hypot(x - T.x, y - T.y)); } else if (e.type !== 'lostpointercapture') { T.n = Math.max(0, T.n - 1); if (T.n || T.m > 9 || e.timeStamp - T.t > 420 || e.type === 'pointercancel' || this.tutorial) return; const z = this.map.zoneAt(x, y); if (z) this.pages.zone(z.id); else if (env.trial) this.pages.trial?.tap(this.map.at(x, y)); } }
  /** Solo en el modo de pruebas: aparece en otro sitio. */
  teleport(p: LatLon, near = 320) { if (!env.trial || !this.sim) return; HERE.set(p); this.gps.reset(); this.lastPos = null; this.player = null; this.anchor.clear(); this.lastScan = 0; this.sim.teleport({ x: 0, y: 0 }); this.world.follow(p); this.map.jump(p, near); this.map.follow = true; this.hud.refreshMap(); }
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
