import { GROUND, INK } from './strip';

export const LOOKS = ['faint', 'plain', 'chosen'] as const;
export type Look = (typeof LOOKS)[number];

export interface Dot {
  /** Position on the map, 0 to 1. */
  x: number;
  y: number;
  /** 0 to 1. A high tone is a larger and brighter dot. */
  tone: number;
  look: Look;
}

/** Where the map is on the screen, in CSS pixels. */
export interface DotView {
  width: number;
  height: number;
  /** The place of the map corner 0, 0. */
  origin: { x: number; y: number };
  /** The size of the full map. */
  scale: { x: number; y: number };
  dotSize: number;
}

export interface DotMap {
  /** The graphics card keeps the dots. Call this only when they change. */
  load(dots: readonly Dot[]): void;
  draw(view: DotView): void;
  dispose(): void;
}

/** Radius of a plain dot in CSS pixels. */
export const dotRadius = (tone: number, dotSize: number) => (3.2 + 3.4 * tone) * dotSize;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 place;
layout(location = 1) in vec2 toneAndLook;
uniform vec2 screen, origin, scale;
uniform float dotSize, ratio;
flat out float tone, look, radius, extent;
void main() {
  tone = toneAndLook.x;
  look = toneAndLook.y;
  radius = look < 0.5 ? max(1.2, 2.0 * dotSize) : (3.2 + 3.4 * tone) * dotSize;
  extent = radius + (look > 1.5 ? 5.0 : 2.0);
  vec2 at = (origin + place * scale) / screen * 2.0 - 1.0;
  gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
  gl_PointSize = 2.0 * extent * ratio;
}`;

/** A plain dot has a thin dark edge, so that dots on top of each other stay apart. A chosen dot has a light ring. */
const FRAGMENT = `#version 300 es
precision highp float;
flat in float tone, look, radius, extent;
uniform float ratio;
uniform vec3 ground, ink;
out vec4 colour;
float inside(float limit, float d) { return clamp((limit - d) * ratio + 0.5, 0.0, 1.0); }
vec3 warm(float t) {
  vec3 low = vec3(0.330, 0.305, 0.230), middle = vec3(0.732, 0.653, 0.468), high = vec3(0.960, 0.936, 0.880);
  return t < 0.5 ? mix(low, middle, t * 2.0) : mix(middle, high, t * 2.0 - 1.0);
}
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0 * extent;
  vec3 fill = look < 0.5 ? vec3(0.208, 0.196, 0.169) : warm(tone);
  vec3 c = mix(ground, fill, inside(radius, d));
  float a = inside(radius + (look < 0.5 ? 0.0 : 1.0), d);
  if (look > 1.5) {
    c = mix(ink, c, inside(radius + 2.0, d));
    a = inside(radius + 4.0, d);
  }
  colour = vec4(c * a, a);
}`;

/** The colour of a plain dot, the same as in the program above. */
export function toneColour(tone: number): string {
  const [low, middle, high] = [[84, 78, 59], [187, 167, 119], [245, 239, 224]];
  const [from, to, share] = tone < 0.5 ? [low, middle, tone * 2] : [middle, high, tone * 2 - 1];
  return `rgb(${from.map((value, i) => Math.round(value + (to[i] - value) * share)).join(' ')})`;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? 'The map program failed.');
  return program;
}

function setUp(gl: WebGL2RenderingContext) {
  const program = link(gl);
  const buffer = gl.createBuffer();
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const location of [0, 1]) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 16, location * 8);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform3fv(place('ground'), rgb(GROUND));
  gl.uniform3fv(place('ink'), rgb(INK));
  gl.clearColor(...rgb(GROUND), 1);
  return {
    screen: place('screen'), origin: place('origin'), scale: place('scale'), dotSize: place('dotSize'), ratio: place('ratio'),
    remove() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

/** Draws many thousand dots in one step. Returns null when the browser has no WebGL2. */
export function createDotMap(canvas: HTMLCanvasElement): DotMap | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return null;
  let parts = setUp(gl);
  let data = new Float32Array();
  let last: DotView | null = null;

  const upload = () => gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

  function draw(view: DotView) {
    last = view;
    if (gl!.isContextLost()) return;
    const ratio = devicePixelRatio || 1;
    const width = Math.round(view.width * ratio);
    const height = Math.round(view.height * ratio);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl!.viewport(0, 0, width, height);
    gl!.uniform2f(parts.screen, view.width, view.height);
    gl!.uniform2f(parts.origin, view.origin.x, view.origin.y);
    gl!.uniform2f(parts.scale, view.scale.x, view.scale.y);
    gl!.uniform1f(parts.dotSize, view.dotSize);
    gl!.uniform1f(parts.ratio, ratio);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.drawArrays(gl!.POINTS, 0, data.length / 4);
  }

  // Without preventDefault, the browser never gives the context back.
  const lost = (event: Event) => event.preventDefault();
  const restored = () => {
    parts = setUp(gl);
    upload();
    if (last) draw(last);
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  return {
    load(dots) {
      data = new Float32Array(dots.length * 4);
      let i = 0;
      // Faint dots are first in the data, so that they are below all other dots.
      LOOKS.forEach((look, code) => {
        for (const dot of dots) if (dot.look === look) data.set([dot.x, dot.y, dot.tone, code], 4 * i++);
      });
      upload();
    },
    draw,
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      parts.remove();
    },
  };
}
