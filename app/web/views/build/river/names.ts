import { DIM, GROUND, INK } from '../../../draw/strip';
import { toScreen, type Camera, type Size } from './camera';
import type { Content } from './content';
import type { Layout } from './layout';
import { m } from '../../../words';

const COLOUR = { bad: '#ff8a75', way: '#2b3a42', edge: '#413d34' };
const BODY = '"Sofia Sans Variable", sans-serif';
export const NAME = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
/** The space that a chip with words and its gaps take from the name of a phase, in pixels. */
const CHIP = 90;
/** The corner of the names and the numbers has the button for the full river. */
const CORNER = 36;
/** Fewer ways than this into a phase is a thin place. */
const FEW_WAYS = 3;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Release", or "Rele…" when there is less space. Empty: there is no space. */
function shorten(g: CanvasRenderingContext2D, name: string, space: number): string {
  if (g.measureText(name).width <= space) return name;
  let text = name;
  while (text.length > 1 && g.measureText(`${text}…`).width > space) text = text.slice(0, -1);
  return text.length > 1 ? `${text}…` : '';
}

/** Text that is easy to read on lines and covers. */
export function halo(g: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string) {
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.strokeStyle = GROUND;
  g.strokeText(text, x, y);
  g.fillStyle = colour;
  g.fillText(text, x, y);
}

/** The names of the phases and the numbers of the energy stay at the edge of the view, above all songs. `landing` is the phase that gets the song in the hand. */
export function drawNames(g: CanvasRenderingContext2D, size: Size, camera: Camera, layout: Layout, { waysInto, isLinked }: Pick<Content, 'waysInto' | 'isLinked'>, landing?: string) {
  /** Where the part of the phase starts and ends that is in the view. */
  const span = (i: number) => {
    const axis = camera.upright ? 'y' : 'x';
    return [toScreen(camera, { t: layout.areas[i].from, e: 0 })[axis], toScreen(camera, { t: layout.areas[i].to, e: 0 })[axis]];
  };
  const nameFont = `800 22px ${NAME}`;
  /** Between two phases with songs. Before the person makes links, no way is not a problem, so nothing shows. */
  const hasChip = (i: number) => layout.areas[i].songs > 0 && layout.areas.slice(0, i).some((a) => a.songs > 0) && (isLinked || waysInto[i] > 0);
  g.textBaseline = 'middle';

  if (camera.upright) {
    layout.areas.forEach((area, i) => {
      const [from, to] = span(i);
      if (to < 0 || from > size.height) return;
      const y = Math.min(Math.max(from, 0) + 16, to - 14);
      g.font = nameFont;
      g.textAlign = 'left';
      halo(g, capital(area.phase), 12, y, landing && landing !== area.phase ? DIM : INK);
      const width = g.measureText(capital(area.phase)).width;
      g.font = `400 14px ${BODY}`;
      const songs = area.songs ? m.app_tracks({ count: area.songs }) : m.build_empty();
      halo(g, songs, 20 + width, y + 1, DIM);
      if (from > 0 && hasChip(i)) waysChip(g, waysInto[i], isLinked, 32 + width + g.measureText(songs).width, y, 'left');
    });
    g.fillStyle = GROUND;
    g.fillRect(0, size.height - 24, size.width, 24);
    g.font = `600 14px ${BODY}`;
    g.textAlign = 'left';
    g.fillStyle = DIM;
    g.fillText(m.explore_measure_energy(), 10, size.height - 11);
    g.textAlign = 'center';
    for (const band of layout.bands) {
      const { x } = toScreen(camera, { t: 0, e: (band.from + band.to) / 2 });
      if (x > 70 && x < size.width - 8) g.fillText(String(band.energy), x, size.height - 11);
    }
    return;
  }

  g.fillStyle = GROUND;
  g.fillRect(0, 0, size.width, 34);
  g.fillStyle = COLOUR.edge;
  g.fillRect(0, 33, size.width, 1);
  // A chip with the ways stands on the border of two phases. The name of the phase starts after it.
  g.font = nameFont;
  const isTight = layout.areas.some((area, i) => span(i)[1] - span(i)[0] < g.measureText(capital(area.phase)).width + CHIP);
  const chip = (i: number) => {
    const [from] = span(i);
    return hasChip(i) && from > 0 && from < size.width ? waysChip(g, waysInto[i], isLinked, from, 17, 'center', isTight) : null;
  };
  const chips = layout.areas.map((_, i) => chip(i));
  layout.areas.forEach((area, i) => {
    const [from, to] = span(i);
    if (to < 0 || from > size.width) return;
    const start = Math.max(chips[i]?.right ?? from, CORNER);
    const end = Math.min(chips[i + 1]?.left ?? to, size.width);
    g.font = nameFont;
    const name = shorten(g, capital(area.phase), end - start - 8);
    const songs = area.songs ? m.app_tracks({ count: area.songs }) : m.build_empty();
    const nameWidth = g.measureText(name).width;
    g.font = `400 14px ${BODY}`;
    const songsWidth = g.measureText(songs).width;
    const isFull = end - start >= nameWidth + songsWidth + 28;
    // In a wide phase, the name is at the start. In a narrow phase, it is in the middle of its space.
    const x = Math.max(start + 8, Math.min(start + 14, end - nameWidth - (isFull ? songsWidth + 8 : 0) - 8));
    g.save();
    g.beginPath();
    g.rect(start, 0, Math.max(0, end - start), 33);
    g.clip();
    if (landing === area.phase) {
      g.fillStyle = COLOUR.way;
      g.fillRect(from, 0, to - from, 33);
    }
    g.textAlign = 'left';
    g.font = nameFont;
    g.fillStyle = area.songs || landing === area.phase ? INK : DIM;
    g.fillText(name, x, 18);
    g.font = `400 14px ${BODY}`;
    g.fillStyle = DIM;
    if (isFull) g.fillText(songs, x + nameWidth + 8, 19);
    g.restore();
  });
  // On top of the shade of the phase.
  if (landing) layout.areas.forEach((_, i) => chip(i));

  g.font = `600 14px ${BODY}`;
  g.textAlign = 'left';
  halo(g, m.explore_measure_energy(), 8, 48, DIM);
  for (const band of layout.bands) {
    const { y } = toScreen(camera, { t: 0, e: (band.from + band.to) / 2 });
    // The number of the highest band stays below the word.
    const top = toScreen(camera, { t: 0, e: band.from }).y;
    if (top > 72 && y < size.height - 8) halo(g, String(band.energy), 10, Math.max(y, 66), DIM);
  }
}

/** The number of ways into a phase. With `warns`, a thin place has the warning colour. In a tight space, only the number shows. */
function waysChip(g: CanvasRenderingContext2D, ways: number, warns: boolean, x: number, y: number, align: 'center' | 'left', isTight = false): { left: number; right: number } {
  g.font = `700 14px ${BODY}`;
  const text = isTight ? String(ways) : m.build_link_count({ count: ways });
  const width = g.measureText(text).width + 14;
  const left = align === 'left' ? x : x - width / 2;
  g.beginPath();
  g.roundRect(left, y - 10, width, 20, 10);
  const isThin = warns && ways < FEW_WAYS;
  g.fillStyle = isThin ? COLOUR.bad : COLOUR.way;
  g.fill();
  g.fillStyle = isThin ? GROUND : INK;
  g.textAlign = 'center';
  g.fillText(text, left + width / 2, y + 1);
  return { left: left - 4, right: left + width + 4 };
}
