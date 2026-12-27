/**
 * Reconocedor de suelo: DeepLabV3+ con MobileNetV2 entrenado en ADE20K (TensorFlow Models, licencia Apache 2.0), con los pesos en
 * enteros de 8 bits (2,4 MB). Corre entero en la tarjeta gráfica del móvil; ninguna imagen sale de él.
 * Entrada: imagen RGB de lados 8k+1. Salida, a un cuarto de resolución: probabilidad de cada uno de los siete grupos.
 */
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-webgl';
/** suelo pisable · calzada · peldaños · personas y animales · planos grandes (se confunden con el suelo visto desde arriba) · resto de obstáculos · agua */
export const GROUPS = 7;
type Layer = [string, 'C' | 'D', number[], number, number, number, number];
interface L { op: 'C' | 'D'; w: tf.Tensor4D; b: tf.Tensor1D; s: number; }
export class GroundNet {
  private l = new Map<string, L>(); private g: number[] = [];
  static async load(url: string): Promise<GroundNet> {
    await tf.setBackend('webgl'); await tf.ready(); tf.env().set('WEBGL_DELETE_TEXTURE_THRESHOLD', 0); const r = await fetch(url); if (!r.ok) throw new Error(`modelo: ${r.status}`); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { g: number[]; l: Layer[] }, o0 = 4 + n, N = new GroundNet(); N.g = h.g;
    for (const [name, op, shape, s, o, so, bo] of h.l) {
      const len = shape.reduce((a, c) => a * c, 1), q = new Int8Array(b, o0 + o, len), ch = op === 'D' ? shape[2]! : shape[3]!, sc = new Float32Array(b.slice(o0 + so, o0 + so + ch * 4)), bias = new Float32Array(b.slice(o0 + bo, o0 + bo + ch * 4)), w = new Float32Array(len); for (let i = 0; i < len; i++) w[i] = q[i]! * sc[i % ch]!;
      N.l.set(name, { op, w: tf.tensor4d(w, shape as [number, number, number, number]), b: tf.tensor1d(bias), s });
    }
    return N;
  }
  private c(x: tf.Tensor4D, n: string, d = 1, act: 'relu6' | 'relu' | 'linear' = 'relu6'): tf.Tensor4D { const { op, w, b, s } = this.l.get(n)!; return op === 'C' ? tf.fused.conv2d({ x, filter: w, strides: s, pad: 'same', bias: b, activation: act }) : tf.fused.depthwiseConv2d({ x, filter: w, strides: s, pad: 'same', dilations: d, bias: b, activation: act }); }
  /** @param img imagen ya a tamaño de la red */
  async run(img: ImageBitmap | ImageData): Promise<{ w: number; h: number; p: Uint8Array }> {
    const out = tf.tidy(() => {
      let x = tf.sub(tf.div(tf.expandDims(tf.browser.fromPixels(img as ImageData, 3), 0), 127.5), 1) as tf.Tensor4D, low!: tf.Tensor4D; x = this.c(x, 'Conv');
      for (let i = 0; i < 17; i++) { const n = i ? `e_${i}` : 'e', d = i < 7 ? 1 : i < 14 ? 2 : 4; let y = x; if (i) y = this.c(y, `${n}/expand`); y = this.c(y, `${n}/depthwise`, d); if (i === 2) low = y; y = this.c(y, `${n}/project`, 1, 'linear'); x = i && y.shape[1] === x.shape[1] && y.shape[3] === x.shape[3] ? tf.add(x, y) : y; }
      const [, h, w] = x.shape, p = tf.tile(this.c(tf.mean(x, [1, 2], true) as tf.Tensor4D, 'image_pooling', 1, 'relu'), [1, h, w, 1]), a = this.c(x, 'aspp0', 1, 'relu'); x = this.c(tf.concat([p, a], 3) as tf.Tensor4D, 'concat_projection', 1, 'relu');
      const f = this.c(low, 'decoder/feature_projection0', 1, 'relu'); x = tf.concat([tf.image.resizeBilinear(x, [f.shape[1], f.shape[2]], true), f], 3) as tf.Tensor4D; for (const j of [0, 1]) { x = this.c(x, `decoder/decoder_conv${j}_depthwise`, 1, 'relu'); x = this.c(x, `decoder/decoder_conv${j}_pointwise`, 1, 'relu'); }
      x = this.c(x, 'logits/semantic', 1, 'linear'); const [, H, W] = x.shape; let o = 0; const g = this.g.map(k => { const m = tf.max(tf.slice(x, [0, 0, 0, o], [1, H, W, k]), 3, true); o += k; return m; }); return tf.mul(tf.softmax(tf.concat(g, 3)), 255) as tf.Tensor4D;
    });
    const d = await out.data(), h = out.shape[1], w = out.shape[2]; out.dispose(); return { w, h, p: Uint8Array.from(d, v => v + .5) };
  }
  dispose() { this.l.forEach(l => { l.w.dispose(); l.b.dispose(); }); this.l.clear(); }
}
