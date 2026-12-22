import { pyramidOf, LEVELS, WIDTH, type Curve } from './curve';
import { GROUND, HEIGHT_POWER, rgb, STEM, WARNING } from './look';
import type { Phrase } from './phrases';
import type { Box } from './scale';

/**
 * Draws curves with the graphics chip. All pictures of the page share one hidden canvas, because a browser gives a page only few of them.
 * One shader reads a pyramid of maxima from a texture, so each zoom reads at most three values for each column and stem.
 */
export interface CurvePicture {
  curve: Curve;
  phrases: Phrase[];
}

export interface CurvePlace {
  /** In pixels of the screen. */
  box: Box;
  /** The number of the first column, counted from second 0 of the track. */
  column: number;
  columnsPerSecond: number;
  /** The width of a thin line in pixels of the screen. */
  line: number;
  /** The beat is up and the song is down. */
  turned?: boolean;
  /** The voice has the colour of a warning. */
  warns?: boolean;
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray curve;
uniform int offsets[${LEVELS}];
uniform int counts[${LEVELS}];
uniform vec2 size;
uniform float origin;           // number of the first column, counted from second 0
uniform float step_;            // values of the curve for each column
uniform float far;              // 0: close by, 1: from far away
uniform vec3 colors[5];         // voice, melody, bass, kick, hats
uniform vec3 ground;
uniform float line;             // width of a thin line, in pixels
uniform bool turned;
out vec4 result;

struct Column { vec4 peak; vec4 body; vec2 hats; float sings; };

vec4 texel(int layer, int level, int i) {
  if (i < 0 || i >= counts[level]) return vec4(0.0);
  int p = offsets[level] + i;
  return texelFetch(curve, ivec3(p % ${WIDTH}, p / ${WIDTH}, layer), 0);
}
vec4 read(int layer, float from, float to) {
  float wide = to - from;
  if (wide < 1.0) {
    float at = (from + to) * 0.5 - 0.5;
    float i = floor(at);
    return mix(texel(layer, 0, int(i)), texel(layer, 0, int(i) + 1), at - i);
  }
  int level = min(int(floor(log2(wide))), ${LEVELS - 1});
  float unit = exp2(float(level));
  int a = int(floor(from / unit));
  int b = int(floor((to - 0.001) / unit));
  vec4 most = texel(layer, level, a);
  if (b > a) most = max(most, texel(layer, level, a + 1));
  if (b > a + 1) most = max(most, texel(layer, level, a + 2));
  return most;
}
Column column(float c) {
  float from = c * step_;
  float to = from + step_;
  vec4 third = read(2, from, to);
  return Column(pow(read(0, from, to), vec4(${HEIGHT_POWER})), pow(read(1, from, to), vec4(${HEIGHT_POWER})), pow(third.xy, vec2(${HEIGHT_POWER})), third.z);
}
/** How much of this pixel is under the line through three heights. */
float under(float y, vec3 h) {
  vec2 side = vec2(h.x + h.y, h.y + h.z) * 0.5;
  float low = min(side.x, side.y);
  float high = max(h.y, max(side.x, side.y));
  return clamp((high - y + 0.5) / (high - low + 1.0), 0.0, 1.0);
}
float most(vec3 h) { return max(h.x, max(h.y, h.z)); }

void main() {
  float half_ = size.y * 0.5;
  bool song = (gl_FragCoord.y > half_) != turned;
  float y = abs(gl_FragCoord.y - half_);
  float c = origin + floor(gl_FragCoord.x);
  Column a = column(c - 1.0), b = column(c), d = column(c + 1.0);
  float tall = half_ - 1.0;
  mat3x4 peak = mat3x4(a.peak, b.peak, d.peak) * tall;
  mat3x4 body = mat3x4(a.body, b.body, d.body) * tall;
  vec3 hats = vec3(a.hats.x, b.hats.x, d.hats.x) * tall;
  #define PEAK(i) vec3(peak[0][i], peak[1][i], peak[2][i])
  #define BODY(i) vec3(body[0][i], body[1][i], body[2][i])

  // From far away a stem is one flat tone. Close by, a dark body shows the peaks and a bright core the mean.
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  #define OVER(paint, share) { float s = (share); color = mix(color, (paint), s); alpha = alpha + (1.0 - alpha) * s; }

  vec3 bass = PEAK(2) * 0.86;
  vec3 beat = max(PEAK(3), max(bass, hats));
  vec3 tune = max(PEAK(0), PEAK(1));
  // The other half as a shadow at the back.
  OVER(vec3(0.055, 0.051, 0.043), 0.5 * under(y, song ? beat : tune));
  if (song) {
    OVER(mix(ground, colors[1], mix(0.62, 0.8, far)), under(y, PEAK(1)));
    OVER(colors[1], under(y, BODY(1)));
    // Quiet rests in the stem of the voice are only a shadow of a voice.
    float sings = b.sings;
    vec3 voice = mix(mix(ground, colors[0], 0.34), colors[0], sings);
    float edge = most(PEAK(0));
    if (edge > 1.0) OVER(ground, 0.85 * sings * clamp(edge + 2.5 - y, 0.0, 1.0));
    OVER(mix(ground, voice, mix(0.66, 0.9, far)), mix(0.75, 1.0, sings) * under(y, PEAK(0)));
    OVER(voice, sings * under(y, BODY(0)));
    if (edge > 2.0) OVER(voice, sings * under(y, PEAK(0)) * (1.0 - under(y, PEAK(0) - line)));
  } else {
    vec3 light = mix(colors[3], vec3(1.0), 0.25);
    OVER(mix(ground, colors[3], 0.8), under(y, PEAK(3)));
    OVER(light, under(y, BODY(3)));
    float edge = most(bass);
    if (edge > 1.0) OVER(ground, 0.85 * clamp(edge + 2.0 - y, 0.0, 1.0));
    OVER(mix(ground, colors[2], mix(0.72, 0.9, far)), under(y, bass));
    OVER(colors[2], under(y, BODY(2) * 0.86));
    // A loud bass does not hide the kick: close by it stays as a light veil, and always with a line on top.
    float kick = under(y, PEAK(3));
    OVER(light, mix(0.26, 0.0, far) * kick * under(y, bass));
    if (most(PEAK(3)) > 2.0) OVER(light, mix(0.9, 0.6, far) * kick * (1.0 - under(y, PEAK(3) - line * 1.3)));
    // Hats are short needles at the middle. From far away they are one line, so they go.
    float close = 1.0 - far;
    vec3 needle = hats * 0.32;
    if (close > 0.0 && most(needle) > 1.0) {
      OVER(ground, 0.6 * close * clamp(most(needle) + 1.5 - y, 0.0, 1.0));
      OVER(colors[4], 0.82 * close * under(y, needle));
    }
  }
  result = vec4(color * alpha, alpha);
}`;

const NAMES = ['offsets', 'counts', 'size', 'origin', 'step_', 'far', 'colors', 'ground', 'line', 'turned'] as const;
const colors = (voice: string) => [voice, STEM.instruments, STEM.bass, STEM.kick, STEM.hihat].flatMap(rgb);
const [CALM, WARNS] = [colors(STEM.vocal), colors(WARNING)];
/** Seconds in one column of pixels. Closer than the first one, a kick has a form. Farther than the second one, it is a part of a flat tone. */
const [CLOSE, FAR] = [0.035, 0.065];
/** The deck, a change and the songs around them. */
const KEEP = 8;

interface Loaded {
  texture: WebGLTexture;
  offsets: number[];
  counts: number[];
}

interface Chip {
  gl: WebGL2RenderingContext;
  at: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
  /** The last used curve is at the end. */
  loaded: Map<Curve, Loaded>;
}

/** Undefined: not asked yet. Null: the browser has no graphics chip for us now. */
let chip: Chip | null | undefined;
const waiting = new Set<() => void>();

/** Calls `paint` when the graphics chip was away and is back. The result stops it. */
export function onChipBack(paint: () => void): () => void {
  waiting.add(paint);
  return () => void waiting.delete(paint);
}

function start(gl: WebGL2RenderingContext): Chip | null {
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error('The shader of the waveform does not work.', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.enable(gl.SCISSOR_TEST);
  const at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Chip['at'];
  gl.uniform3fv(at.ground, rgb(GROUND));
  return { gl, at, loaded: new Map() };
}

function open(): Chip | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    chip = null;
    for (const paint of waiting) paint();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    chip = start(gl);
    for (const paint of waiting) paint();
  });
  return start(gl);
}

function load({ gl, loaded }: Chip, { curve, phrases }: CurvePicture): Loaded {
  const known = loaded.get(curve);
  if (known) {
    loaded.delete(curve);
    loaded.set(curve, known);
    return known;
  }
  const sings = new Uint8Array(curve.frames);
  for (const { start, end } of phrases) sings.fill(255, Math.round(start * curve.rate), Math.round(end * curve.rate));
  const { rows, offsets, counts, data } = pyramidOf(curve, sings);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, name, value);
  }
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, WIDTH, rows, 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const entry = { texture, offsets, counts };
  loaded.set(curve, entry);
  if (loaded.size > KEEP) {
    const [oldest, { texture: old }] = loaded.entries().next().value!;
    gl.deleteTexture(old);
    loaded.delete(oldest);
  }
  return entry;
}

/** Draws the part of the curve into the box. False when there is no graphics chip: nothing is drawn. The context must count in pixels of the screen. */
export function drawCurve(g: CanvasRenderingContext2D, picture: CurvePicture, { box, column, columnsPerSecond, line, turned = false, warns = false }: CurvePlace): boolean {
  if (chip === undefined) chip = open();
  if (!chip) return false;
  const [width, height] = [Math.round(box.width), Math.round(box.height)];
  if (width < 1 || height < 1) return true;
  const { gl, at } = chip;
  const { canvas } = gl;
  // A new size needs new memory, so it only grows.
  if (canvas.width < width) canvas.width = Math.ceil(width / 256) * 256;
  if (canvas.height < height) canvas.height = Math.ceil(height / 256) * 256;
  const { texture, offsets, counts } = load(chip, picture);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.viewport(0, 0, width, height);
  gl.scissor(0, 0, width, height);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform1iv(at.offsets, offsets);
  gl.uniform1iv(at.counts, counts);
  gl.uniform2f(at.size, width, height);
  gl.uniform1f(at.origin, column);
  gl.uniform1f(at.step_, picture.curve.rate / columnsPerSecond);
  gl.uniform1f(at.far, Math.max(0, Math.min(1, (1 / columnsPerSecond - CLOSE) / (FAR - CLOSE))));
  gl.uniform1f(at.line, line);
  gl.uniform1i(at.turned, turned ? 1 : 0);
  gl.uniform3fv(at.colors, warns ? WARNS : CALM);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (gl.isContextLost()) return false;
  g.drawImage(canvas as HTMLCanvasElement, 0, canvas.height - height, width, height, Math.round(box.x), Math.round(box.y), width, height);
  return true;
}
