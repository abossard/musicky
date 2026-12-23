import { barAt, barLength, barTime, clock } from '../../core/bars';
import { OWN, sourceName } from '../../core/edits';
import type { Grid, Section, Track } from '../../core/types';
import type { Difference } from './compare';
import { DIM, FONT, GROUND, INK, LABEL_NAMES, mix, SECTION, STEM, STRONG, WARNING } from './look';
import type { Phrase } from './phrases';
import { secondsAt, xOf, type Box, type Scale } from './scale';
import { hatch } from './strip';
import { m, percentText, textOf } from '../words';

type Context = CanvasRenderingContext2D;

/** Height of the row with the bar numbers. */
export const RULER = 16;
/** Half the width of the cut at a start with a confidence of 0 %, in pixels. */
const LEAN = 18;

export interface Block {
  section: Section;
  /** In seconds. */
  from: number;
  to: number;
}
/** The sections in seconds. The first one starts with the file. */
export const blocksOf = ({ sections, grid, duration }: Pick<Track, 'sections' | 'grid' | 'duration'>): Block[] =>
  sections.map((section) => ({ section, from: section.start ? barTime(grid, section.start) : Math.min(0, grid.firstDownbeat), to: Math.min(duration, barTime(grid, section.end)) }));

/** Where the analysis stops, in seconds. */
const endOf = ({ grid, bars, duration }: Track) => Math.min(duration, barTime(grid, bars));

const crisp = (v: number) => Math.round(v * 2) / 2;

function clipped(g: Context, { x, y, width, height }: Box, paint: () => void) {
  g.save();
  g.beginPath();
  g.rect(x, y, width, height);
  g.clip();
  paint();
  g.restore();
}

function line(g: Context, x: number, from: number, to: number, color: string, width: number, dash: number[] = []) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash(dash);
  g.beginPath();
  g.moveTo(x, from);
  g.lineTo(x, to);
  g.stroke();
  g.setLineDash([]);
}

function dot(g: Context, x: number, y: number, r: number, fill: string, stroke: string) {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = stroke;
  g.lineWidth = 1.25;
  g.stroke();
}

/** The ground: each section has a dark, flat colour. A buildup is a wedge, so its form says it too. */
export function drawGround(g: Context, scale: Scale, track: Track, share: number) {
  const { box } = scale;
  clipped(g, box, () => {
    g.fillStyle = GROUND;
    g.fillRect(box.x, box.y, box.width, box.height);
    const end = Math.max(box.x, xOf(scale, endOf(track)));
    // A part without a section has the ground of the picture, only a little lighter.
    const start = Math.max(box.x, xOf(scale, 0));
    g.fillStyle = mix(GROUND, DIM, 0.12);
    if (end > start) g.fillRect(start, box.y, Math.min(end, box.x + box.width) - start, box.height);
    const blocks = blocksOf(track);
    for (const { section, from, to } of blocks) {
      const [a, b] = [xOf(scale, from), xOf(scale, to)];
      if (b < box.x || a > box.x + box.width) continue;
      const wedge = section.label === 'buildup';
      g.fillStyle = mix(GROUND, SECTION[section.label], share * (wedge ? 0.45 : 1));
      g.fillRect(a, box.y, b - a, box.height);
      if (!wedge) continue;
      g.fillStyle = mix(GROUND, SECTION.buildup, share * 1.25);
      g.beginPath();
      g.moveTo(a, box.y + box.height / 2);
      g.lineTo(b, box.y);
      g.lineTo(b, box.y + box.height);
      g.fill();
    }
    const last = Math.min(box.x + box.width, xOf(scale, track.duration));
    if (last - end > 6) hatch(g, end, last - end, box.height, 1, box.y);
  });
}

/** The words after the name of a section: its length, and how sure its start is or what the person changed. */
function notesOf(block: Block, grid: Grid, change: Difference['sections'][number], long: boolean): string[] {
  const { section } = block;
  const who = !section.by || section.by === OWN ? m.deck_by_you() : textOf(sourceName(section.by));
  const by = change ? (change.label ? m.deck_was({ label: LABEL_NAMES[change.label]() }) : who) : section.by ? (section.by === OWN ? m.deck_confirmed() : who) : long && section.start > 0 && section.confidence != null ? percentText(section.confidence / 100) : '';
  const length = long ? m.deck_bars({ count: Math.round((block.to - Math.max(0, block.from)) / barLength(grid)) }) : '';
  return [[length, by].filter(Boolean).join(', '), by].filter(Boolean);
}

interface NamesLook {
  height: number;
  strong: boolean;
  /** This section has a frame. */
  chosen: number | null;
  /** The names are below the box. */
  below?: boolean;
  /** A marker covers these places, so a name that starts there moves to the right. */
  markers?: number[];
}

/** The names of the sections. `strong` has the colour as the ground, and its cuts lean when a start is not sure. A thin line below shows the source where the person changed it. */
export function drawNames(g: Context, scale: Scale, track: Track, difference: Difference | null, { height, strong, chosen, below = false, markers = [] }: NamesLook) {
  const { x, width } = scale.box;
  const top = below ? scale.box.y + scale.box.height : scale.box.y - height;
  const right = x + width;
  const blocks = blocksOf(track);
  clipped(g, { x, y: top, width, height }, () => {
    g.textBaseline = 'middle';
    blocks.forEach(({ section, from, to }, i) => {
      const [a, b] = [crisp(xOf(scale, from)), crisp(xOf(scale, to))];
      if (b < x || a > right) return;
      if (strong) {
        // A straight cut is a sure start. The more the cut leans, the less sure it is.
        const lean = !i || difference?.sections[i] || section.confidence == null ? 0 : (1 - section.confidence / 100) * LEAN;
        const cut = (from: number, to: number) => {
          g.beginPath();
          g.moveTo(a + lean + from, top);
          g.lineTo(to, top);
          g.lineTo(to, top + height);
          g.lineTo(a - lean + from, top + height);
          g.fill();
        };
        g.fillStyle = GROUND;
        cut(-1.5, a + LEAN);
        g.fillStyle = SECTION[section.label];
        cut(0, b + LEAN);
      } else {
        g.fillStyle = mix(GROUND, SECTION[section.label], 0.26);
        g.fillRect(a, top, b - a, height);
        g.fillStyle = SECTION[section.label];
        g.fillRect(a, below ? top + height - 4 : top, Math.max(1, b - a - 1), 4);
      }
    });
    const end = xOf(scale, endOf(track));
    if (strong && end < right) {
      g.fillStyle = GROUND;
      g.fillRect(end, top, right - end, height);
    }
    if (difference) drawSource(g, scale, track, difference, top + height);
    blocks.forEach((block, i) => {
      const { section, from, to } = block;
      const [a, b] = [Math.max(x, xOf(scale, from)), Math.min(right, xOf(scale, to))];
      if (b - a < 12) return;
      const middle = top + height / 2 + (strong ? 0.5 : below ? -1.5 : 1.5);
      clipped(g, { x: a, y: top, width: b - a - 3, height }, () => {
        g.fillStyle = strong ? GROUND : INK;
        g.font = STRONG;
        const name = LABEL_NAMES[section.label]();
        const wide = g.measureText(name).width;
        const left = a + (markers.some((x) => Math.abs(x - a) < 3) ? 15 : 7);
        if (b - left <= wide + 5) return;
        g.fillText(name, left, middle);
        g.font = FONT;
        g.globalAlpha = 0.72;
        const note = notesOf(block, track.grid, difference?.sections[i] ?? null, !strong).find((n) => b - left > wide + 13 + g.measureText(n).width);
        if (note) g.fillText(note, left + 6 + wide, middle);
      });
      if (i !== chosen) return;
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.strokeRect(crisp(xOf(scale, from)) + 1, top + 1, (to - from) * scale.pps - 3, height - 2);
    });
    const last = Math.max(x, end);
    if (Math.min(right, xOf(scale, track.duration)) - last > 100) {
      g.fillStyle = DIM;
      g.font = FONT;
      g.fillText(m.deck_no_sections(), last + 8, top + height / 2 + 0.5);
    }
  });
}

/** A thin line in the colour of the source where it says something else. */
function drawSource(g: Context, scale: Scale, { grid, sections }: Track, difference: Difference, bottom: number) {
  for (const old of difference.source) {
    for (const now of sections) {
      const [start, end] = [Math.max(old.start, now.start), Math.min(old.end, now.end)];
      if (old.label === now.label || end <= start) continue;
      const [a, b] = [xOf(scale, barTime(grid, start)), xOf(scale, barTime(grid, end))];
      g.fillStyle = GROUND;
      g.fillRect(a, bottom - 6, b - a, 6);
      g.fillStyle = SECTION[old.label];
      g.fillRect(a, bottom - 4, b - a, 4);
    }
  }
}

/** The start of each section. The drawn part of the line is the confidence: 100 % is a full line, 50 % is half dashes. A changed start shows where it was. */
export function drawBorders(g: Context, scale: Scale, { sections, grid }: Track, difference: Difference | null, hot: number | null, top: number) {
  const { box } = scale;
  const { x, y, width } = box;
  const bottom = y + box.height;
  const visible = (at: number) => at > x && at < x + width;
  sections.forEach((section, i) => {
    if (!section.start) return;
    const at = crisp(xOf(scale, barTime(grid, section.start)));
    const change = difference?.sections[i];
    const moved = change?.start != null && change.start !== section.start;
    const mine = moved || change?.start === null;
    if (moved) {
      const was = crisp(xOf(scale, barTime(grid, change!.start!)));
      if (visible(was)) line(g, was, y, bottom, DIM, 1, [2, 3]);
      const [a, b] = [Math.max(x, Math.min(was, at)), Math.min(x + width, Math.max(was, at))];
      g.fillStyle = INK;
      if (b > a) g.fillRect(a, y + 6.5, b - a, 1);
      if (visible(was)) dot(g, was, y + 7, 3.5, GROUND, INK);
    }
    if (!visible(at)) return;
    const sure = mine || section.confidence == null ? 1 : section.confidence / 100;
    line(g, at, top, bottom, INK, i === hot ? 3 : 1.5, sure > 0.97 ? [] : [12 * sure, 12 * (1 - sure)]);
    if (mine || i === hot) dot(g, at, y + 7, 4, INK, GROUND);
  });
  for (const bar of difference?.gone ?? []) {
    const at = crisp(xOf(scale, barTime(grid, bar)));
    if (!visible(at)) continue;
    line(g, at, y, bottom, DIM, 1, [2, 3]);
    dot(g, at, y + 7, 3.5, GROUND, INK);
  }
}

const fade = (space: number, from: number, to: number) => Math.max(0, Math.min(1, (space - from) / (to - from)));

/** Bars and beats. Finer lines come when they have space. */
export function drawGrid(g: Context, scale: Scale, grid: Grid, strong: boolean, numbers = true) {
  const { x, y, width, height } = scale.box;
  const bar = barLength(grid) * scale.pps;
  const group = [1, 2, 4, 8, 16, 32, 64].find((n) => n * bar >= 58) ?? 128;
  const [bars, beats] = [fade(bar, 7, 22), fade(bar / 4, 7, 14)];
  clipped(g, { x, y, width, height: numbers ? height + RULER : height }, () => {
    g.fillStyle = INK;
    g.font = FONT;
    g.textBaseline = 'middle';
    for (let i = Math.floor(barAt(grid, scale.from)) - 1; i <= Math.ceil(barAt(grid, secondsAt(scale, x + width))); i++) {
      const at = crisp(xOf(scale, barTime(grid, i)));
      const main = i % group === 0;
      if (main || bars) {
        g.globalAlpha = main ? (strong ? 0.9 : 0.42) : bars * (strong ? 0.6 : 0.24);
        g.fillRect(at - 0.5, y, 1, height);
        g.globalAlpha = main ? 1 : bars * 0.6;
        g.fillRect(at - 0.5, y + height, 1, main ? 7 : 5);
      }
      if (main) {
        g.globalAlpha = 1;
        g.fillStyle = i === 0 ? INK : DIM;
        g.fillText(i < 0 ? String(i) : i === 0 ? m.deck_bar_number({ bar: 1 }) : String(i + 1), at + 4, y + height + 9);
        g.fillStyle = INK;
      }
      if (i === 0) {
        g.beginPath();
        g.moveTo(at - 4, y + height + 6);
        g.lineTo(at + 4, y + height + 6);
        g.lineTo(at, y + height);
        g.fill();
      }
      if (!beats) continue;
      g.globalAlpha = beats * (strong ? 0.6 : 0.5);
      for (let beat = 1; beat < 4; beat++) {
        const tick = crisp(xOf(scale, barTime(grid, i + beat / 4)));
        g.fillRect(tick - 0.5, y, 1, strong ? height : 5);
        g.fillRect(tick - 0.5, y + height - (strong ? 0 : 5), 1, strong ? 4 : 9);
      }
    }
  });
}

/** Another beat grid, to compare: ticks that hang from the top, and a dashed line at each bar 1. */
export function drawOtherGrid(g: Context, scale: Scale, { firstDownbeat, period }: Pick<Grid, 'firstDownbeat' | 'period'>, color = WARNING) {
  const { box } = scale;
  if (period * scale.pps < 7) return;
  clipped(g, box, () => {
    for (let i = Math.floor((scale.from - firstDownbeat) / period); firstDownbeat + i * period < secondsAt(scale, box.x + box.width); i++) {
      const at = xOf(scale, firstDownbeat + i * period);
      const one = i % 4 === 0;
      g.globalAlpha = one ? 1 : 0.75;
      line(g, at, box.y, box.y + (one ? box.height : 16), color, 1.5, one ? [4, 3] : []);
    }
  });
}

/** Under each part where a voice sings: a line, a flag at its start, and its number of bars. */
export function drawPhrases(g: Context, scale: Scale, phrases: Phrase[], grid: Grid, turned = false) {
  const { box } = scale;
  const bar = barLength(grid) * scale.pps;
  if (bar < 5) return;
  const axis = Math.round(box.y + box.height / 2);
  const [far, away] = turned ? [box.y + box.height, -1] : [box.y, 1];
  clipped(g, box, () => {
    g.font = FONT;
    g.textBaseline = 'middle';
    for (const { start, end } of phrases) {
      const [a, b] = [xOf(scale, start), xOf(scale, end)];
      if (b < box.x || a > box.x + box.width) continue;
      g.fillStyle = GROUND;
      g.fillRect(a, turned ? axis - 2 : axis + 1, b - a, 1);
      g.fillStyle = STEM.vocal;
      g.fillRect(a, axis - 1, b - a, 2);
      g.fillRect(a - 0.75, Math.min(far, axis), 1.5, box.height / 2);
      g.beginPath();
      g.moveTo(a, far);
      g.lineTo(a + 9, far + 4.5 * away);
      g.lineTo(a, far + 9 * away);
      g.fill();
      const space = Math.min(b, box.x + box.width) - Math.max(a, box.x);
      const count = Math.max(1, Math.round((end - start) / barLength(grid)));
      const text = space > 110 ? m.deck_bars({ count }) : String(count);
      const wide = g.measureText(text).width + 8;
      if (space < wide + 20) continue;
      const left = Math.max(a, box.x) + 12;
      g.fillStyle = GROUND;
      g.beginPath();
      g.roundRect(left, axis - 8, wide, 16, 3);
      g.fill();
      g.fillStyle = STEM.vocal;
      g.fillText(text, left + 4, axis + 1);
    }
  });
}

export function drawPlayhead(g: Context, x: number, top: number, bottom: number, size = 6) {
  g.fillStyle = GROUND;
  g.fillRect(x - 2, top, 4, bottom - top);
  g.fillStyle = INK;
  g.fillRect(x - 1, top, 2, bottom - top);
  g.beginPath();
  g.moveTo(x - size, top);
  g.lineTo(x + size, top);
  g.lineTo(x, top + size * 1.2);
  g.fill();
}

/** A light label beside a place. It stays in the box. */
export function drawNote(g: Context, x: number, y: number, text: string, box: Box, before = false) {
  g.font = STRONG;
  const wide = g.measureText(text).width + 14;
  const left = Math.max(box.x, Math.min(box.x + box.width - wide, before ? x - 10 - wide : x + 10));
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(left, y, wide, 22, 4);
  g.fill();
  g.fillStyle = GROUND;
  g.textBaseline = 'middle';
  g.fillText(text, left + 7, y + 11.5);
}

/** A cue of VirtualDJ. */
export interface Cue {
  name: string;
  seconds: number;
}
const CUE = 18;

/** A line for each cue, with its name at the lower edge. The answer says where the names are, for a pointer. */
export function drawCues(g: Context, scale: Scale, cues: Cue[]): (Box & { seconds: number })[] {
  const { box } = scale;
  const y = box.y + box.height - CUE;
  const places: (Box & { seconds: number })[] = [];
  g.font = FONT;
  g.textBaseline = 'middle';
  clipped(g, box, () => {
    for (const { name, seconds } of cues) {
      const x = crisp(xOf(scale, seconds));
      const width = g.measureText(name).width + 10;
      if (x + width < box.x || x > box.x + box.width) continue;
      g.fillStyle = GROUND;
      g.fillRect(x - 1, y - 1, width + 2, CUE + 1);
      line(g, x, box.y + box.height / 2, box.y + box.height, INK, 1.5);
      g.fillStyle = INK;
      g.fillText(name, x + 5, y + CUE / 2 + 1);
      places.push({ x, y, width, height: CUE, seconds });
    }
  });
  return places;
}

/** Darker outside of the parts that the person hears. */
export function drawHeard(g: Context, scale: Scale, heard: (readonly [number, number])[]) {
  const { box } = scale;
  g.fillStyle = `${GROUND}99`;
  let from = box.x;
  for (const [a, b] of [...heard].sort((x, y) => x[0] - y[0])) {
    if (xOf(scale, a) > from) g.fillRect(from, box.y, Math.min(box.x + box.width, xOf(scale, a)) - from, box.height);
    from = Math.max(from, xOf(scale, b));
  }
  if (from < box.x + box.width) g.fillRect(from, box.y, box.x + box.width - from, box.height);
}

/** A place that a question is about: a strong line with a letter, or with an arrow when there is only one. */
export function drawQuestion(g: Context, x: number, top: number, bottom: number, name: string) {
  g.fillStyle = GROUND;
  g.fillRect(x - 3.5, top + 12, 7, bottom - top - 12);
  g.fillStyle = INK;
  g.fillRect(x - 1.5, top + 12, 3, bottom - top - 12);
  g.beginPath();
  if (!name) {
    g.moveTo(x - 9, top + 6);
    g.lineTo(x + 9, top + 6);
    g.lineTo(x, top + 18);
    g.fill();
    return;
  }
  g.font = STRONG;
  g.roundRect(x - 11, top, 22, 20, 4);
  g.fill();
  g.fillStyle = GROUND;
  g.textBaseline = 'middle';
  g.fillText(name, x - g.measureText(name).width / 2, top + 11);
}

/** A frame around one bar, with a label below its top or at its bottom. */
export function drawBar(g: Context, scale: Scale, grid: Grid, bar: number, name: string, light: boolean) {
  const { box } = scale;
  const [a, b] = [xOf(scale, barTime(grid, bar)), xOf(scale, barTime(grid, bar + 1))];
  if (b < box.x || a > box.x + box.width) return;
  g.fillStyle = `${INK}2e`;
  if (light) g.fillRect(a, box.y, b - a, box.height);
  for (const [color, wide] of [[GROUND, 5], [INK, 2.5]] as const) {
    g.strokeStyle = color;
    g.lineWidth = wide;
    g.beginPath();
    g.roundRect(a, box.y + 1.5, b - a, box.height - 3, 4);
    g.stroke();
  }
  g.font = STRONG;
  drawNote(g, (a + b) / 2 - g.measureText(name).width / 2 - 17, light ? box.y + box.height - 26 : box.y + 5, name, box);
}

/** The words for a start in the hand of the person: where it is, and how far from the source. */
export function borderNote(track: Track, index: number, difference: Difference | null): string {
  const { start } = track.sections[index];
  const was = difference?.sections[index]?.start;
  const by = was == null ? 0 : start - was;
  const values = { bar: start + 1, count: Math.abs(by) };
  if (!by) return m.deck_bar_number(values);
  return by > 0 ? m.deck_bar_later(values) : m.deck_bar_earlier(values);
}

export const placeNote = ({ grid }: Track, seconds: number) => m.deck_bar_time({ bar: Math.floor(barAt(grid, seconds)) + 1, time: clock(seconds) });
