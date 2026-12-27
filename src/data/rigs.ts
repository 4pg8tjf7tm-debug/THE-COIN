/** Detectores de la tienda: solo cambian el aspecto y el timbre. Todos detectan exactamente igual. */
/** Timbre: afinación (1 = clásico), armónicos y dureza del ataque. */ export interface Voice { pitch: number; h2: number; h3: number; soft: number; }
export interface Rig { id: string; n: string; style: string; d: string; price: number; v: Voice; }
const V = (pitch: number, h2 = .18, h3 = .06, soft = 1): Voice => ({ pitch, h2, h3, soft });
export const RIGS: readonly Rig[] = [
  { id: 'clasico', n: 'Clásico', style: 'De serie', d: 'Verde esmaltado, latón y carbono. El de siempre.', price: 0, v: V(1) },
  { id: 'verano', n: 'Verano del 78', style: 'Retro', d: 'Plástico naranja y crema con cromados, como un transistor de playa.', price: 15, v: V(.94, .3, .02, 1.4) },
  { id: 'campana', n: 'Campaña', style: 'Militar', d: 'Pintura verde oliva gastada, lona y hebillas.', price: 30, v: V(.88, .1, .18) },
  { id: 'cala', n: 'Cala', style: 'Playero', d: 'Azul turquesa, blanco y cuerda de barco.', price: 45, v: V(1.08, .1, .02, 1.5) },
  { id: 'obra', n: 'Obra', style: 'Industrial', d: 'Acero, tornillos a la vista y franjas de señalización.', price: 80, v: V(.82, .3, .22, .6) },
  { id: 'blanco', n: 'Blanco', style: 'Minimalista', d: 'Una sola línea, un solo aro. Nada más.', price: 120, v: V(1.12, .03, 0, 1.8) },
  { id: 'expedicion', n: 'Expedición', style: 'Clásico viajero', d: 'Nogal, cuero cosido y latón pulido.', price: 200, v: V(.92, .24, .05, 1.3) },
  { id: 'buzo', n: 'Buzo', style: 'Submarino', d: 'Inoxidable, juntas de goma y un ojo de buey en la bobina.', price: 350, v: V(.8, .4, .05, 1.6) },
  { id: 'radio', n: 'Radio 1936', style: 'Años treinta', d: 'Baquelita, rejilla de tela y dial iluminado.', price: 520, v: V(.9, .34, .12, 1.2) },
  { id: 'carbono', n: 'Carbono', style: 'Profesional', d: 'Fibra de carbono de extremo a extremo y anodizado rojo.', price: 850, v: V(1.05, .12, .1, .7) },
  { id: 'titanio', n: 'Titanio', style: 'Profesional', d: 'Mecanizado de una pieza, aligerado con taladros y teñido por el calor.', price: 1400, v: V(1.1, .1, .14, .7) },
  { id: 'vapor', n: 'Vapor', style: 'Era de las máquinas', d: 'Tuberías de cobre, remaches, engranajes y un manómetro.', price: 2300, v: V(.78, .36, .2, 1) },
  { id: 'deco', n: 'Gran Vía', style: 'Art déco', d: 'Laca negra y abanicos dorados.', price: 3600, v: V(.96, .26, .08, 1.2) },
  { id: 'azulejo', n: 'Talavera', style: 'Cerámica', d: 'Bobina de azulejo pintado en azul, ocre y verde.', price: 5200, v: V(1.02, .2, .02, 1.6) },
  { id: 'nazari', n: 'Alhambra', style: 'Nazarí', d: 'Lacería de estrellas calada sobre esmalte verde.', price: 7900, v: V(.98, .3, .1, 1.4) },
  { id: 'modernista', n: 'Vidriera', style: 'Modernista', d: 'Bronce de líneas vegetales y vidrio de color.', price: 12_000, v: V(1.06, .32, .04, 1.7) },
  { id: 'acero', n: 'Mandoble', style: 'Medieval', d: 'Hoja acanalada, gavilanes y pomo con cruz.', price: 18_000, v: V(.86, .22, .3, .6) },
  { id: 'astrolabio', n: 'Estrellero', style: 'Renacimiento', d: 'La bobina es un astrolabio con su araña de estrellas.', price: 26_000, v: V(1, .36, .16, 1.3) },
  { id: 'orbita', n: 'Órbita', style: 'Futurista', d: 'Tres anillos suspendidos y luz fría.', price: 39_000, v: V(1.18, .05, .02, 1.1) },
  { id: 'relojero', n: 'Gran complicación', style: 'Relojería', d: 'Un calibre esqueleto con sus ruedas y rubíes.', price: 56_000, v: V(1.14, .28, .2, .8) },
  { id: 'damasquino', n: 'Damasquino', style: 'Toledo', d: 'Acero pavonado con hilo de oro incrustado a mano.', price: 82_000, v: V(.9, .3, .14, 1.2) },
  { id: 'flota', n: 'Flota de Indias', style: 'Platería', d: 'Plata repujada, olas y cabos trenzados.', price: 115_000, v: V(1.04, .4, .1, 1.5) },
  { id: 'zafiro', n: 'Zafiro', style: 'Alta joyería', d: 'Oro blanco con zafiros y diamantes engastados.', price: 165_000, v: V(1.2, .3, .08, 1.4) },
  { id: 'dorado', n: 'El Dorado', style: 'Orfebrería', d: 'Un sol de oro macizo con esmeraldas.', price: 240_000, v: V(.84, .42, .16, 1.6) },
  { id: 'moneda', n: 'The Coin', style: 'Colección', d: 'La bobina es una moneda gigante acuñada con el emblema del juego.', price: 320_000, v: V(1, .45, .2, 1.7) },
];
export const rigOf = (id: string): Rig => RIGS.find(r => r.id === id) ?? RIGS[0]!;
