import { IconFocusCentered, IconLasso, IconMinus, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GroupId, SoundGroup, Track, TrackId } from '../../../core/types';
import { player, usePlaying } from '../../player';
import { useStore } from '../../store';
import { panBy, toScreen, WHOLE, zoomAt, type Point, type Size } from './camera';
import { listenToGestures } from './gestures';
import { HoverCard } from './HoverCard';
import { createStage, type GroupName, type Hit, type Stage, type TrackDot } from './stage';
import { MEASURES, toneScale, type Measure } from './tone';

interface Props {
  tracks: Track[];
  /** The tracks that match the search, the group and the folders. All others are faint. */
  shown: ReadonlySet<TrackId>;
  selected: ReadonlySet<TrackId>;
  groups: SoundGroup[];
  group: GroupId | null;
  measure: Measure;
  onMeasure(measure: Measure): void;
  /** The track under the pointer in the list. */
  pointed: TrackId | null;
  onTrack(track: Track): void;
  onGroup(group: GroupId): void;
  onSelect(ids: TrackId[], add: boolean): void;
}

type PlacedTrack = Track & Point;
/** The track under the pointer, where its dot is, and the size of the map. */
type Hovered = { track: PlacedTrack; at: Point; room: Size };
const isPlaced = (track: Track | undefined): track is PlacedTrack => track?.x != null && track.y != null;

/** The view stays the same when the person goes to a different step and comes back. */
let lastCamera = WHOLE;

export function SoundMap(props: Props) {
  const { tracks, shown, selected, groups, group, measure, onMeasure, pointed } = props;
  const byId = useStore((s) => s.byId);
  const set = useStore((s) => s.session.state.set);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const canvas = useRef<HTMLCanvasElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [usable, setUsable] = useState(true);
  const [lassoOn, setLassoOn] = useState(false);
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const loaded = current ? byId.get(current) : undefined;

  const placed = useMemo(() => tracks.filter(isPlaced), [tracks]);
  const scale = useMemo(() => toneScale(tracks, measure), [tracks, measure]);
  const dots = useMemo(
    (): TrackDot[] =>
      placed.map((t) => ({ id: t.id, title: t.title, x: t.x, y: t.y, tone: scale.tone(t), look: selected.has(t.id) ? 'chosen' : shown.has(t.id) ? 'plain' : 'faint' })),
    [placed, scale, shown, selected],
  );
  const names = useMemo(() => groupNames(placed, groups, group), [placed, groups, group]);

  // The gestures always use the newest properties and state.
  const latest = useRef({ ...props, byId, lassoOn });
  useEffect(() => void (latest.current = { ...props, byId, lassoOn }));

  useEffect(() => {
    const made = createStage(canvas.current!, paper.current!, lastCamera);
    if (!made) return setUsable(false);
    stage.current = made;
    const stop = connect(made, paper.current!, latest, setHovered, setLassoOn);
    return () => {
      lastCamera = made.camera();
      stop();
      made.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => stage.current?.show({ dots }), [dots]);
  useEffect(() => stage.current?.show({ names }), [names]);
  useEffect(() => stage.current?.show({ set: set.map((s) => byId.get(s.id)).filter(isPlaced) }), [set, byId]);
  useEffect(() => {
    const mark = pointed ? byId.get(pointed) : hovered?.track;
    stage.current?.show({ pointed: isPlaced(mark) ? mark : null });
  }, [pointed, hovered, byId]);

  useEffect(() => stage.current?.show({ loaded: dots.find((dot) => dot.id === current) ?? null }), [dots, current]);
  const sounds = playing.playing && playing.id === loaded?.id;
  useEffect(() => stage.current?.show({ beat: sounds && loaded ? () => beatOf(loaded) : null }), [sounds, loaded]);

  const follows = playing.mode === 'drops' && playing.playing;
  useEffect(() => {
    const track = current ? latest.current.byId.get(current) : undefined;
    if (isPlaced(track)) stage.current?.visit(track, follows);
  }, [current, follows]);

  useEffect(() => {
    if (!lassoOn) return;
    const cancel = (event: KeyboardEvent) => event.key === 'Escape' && setLassoOn(false);
    addEventListener('keydown', cancel);
    return () => removeEventListener('keydown', cancel);
  }, [lassoOn]);

  const zoom = (factor: number) => {
    const { camera, size, look } = stage.current!;
    look(zoomAt(camera(), size(), { x: size().width / 2, y: size().height / 2 }, factor), true);
  };
  const measures = (Object.keys(MEASURES) as Measure[]).filter((m) => m !== 'vocals' || tracks.some((t) => t.vocals != null));

  if (!usable) return <p className="map-empty">This browser cannot draw the sound map. You can use the list. To see the map, turn on WebGL in the browser settings.</p>;
  return (
    <div className="map">
      <canvas ref={canvas} aria-hidden="true" />
      <canvas ref={paper} className={lassoOn ? 'paper draws' : 'paper'} role="img" aria-label="Sound map. Similar tracks are near each other. The list shows the same tracks." />
      <div className="map-tools">
        <div className="segments" role="group" aria-label="What bright dots show">
          {measures.map((m) => (
            <button key={m} aria-pressed={m === measure} onClick={() => onMeasure(m)}>{MEASURES[m]}</button>
          ))}
        </div>
        <Legend low={scale.low} high={scale.high} />
        <div className="row push">
          <button className="icon" aria-pressed={lassoOn} aria-label="Draw a line around tracks" title="Draw a line around tracks (Shift and drag)" onClick={() => setLassoOn(!lassoOn)}>
            <IconLasso size={18} stroke={1.75} />
          </button>
          <button className="icon wide-only" aria-label="Farther" title="Farther" onClick={() => zoom(1 / 1.6)}><IconMinus size={18} stroke={1.75} /></button>
          <button className="icon wide-only" aria-label="Nearer" title="Nearer" onClick={() => zoom(1.6)}><IconPlus size={18} stroke={1.75} /></button>
          <button className="icon" aria-label="Show the full map" title="Show the full map (double click)" onClick={() => stage.current!.look(WHOLE, true)}>
            <IconFocusCentered size={18} stroke={1.75} />
          </button>
        </div>
      </div>
      {hovered && <HoverCard {...hovered} />}
    </div>
  );
}

function Legend({ low, high }: { low: string; high: string }) {
  return (
    <small className="legend" aria-hidden="true">
      {low}
      <svg width="74" height="14" viewBox="0 0 74 14">
        {['#6b6350', '#97886a', '#bba777', '#dacbac', '#f5efe0'].map((colour, i) => <circle key={colour} cx={6 + i * 15} cy="7" r={3 + i * 0.8} fill={colour} />)}
      </svg>
      {high}
    </small>
  );
}

const beatOf = ({ grid }: Track) => {
  const beats = (player.time() - grid.firstDownbeat) / grid.period;
  return beats - Math.floor(beats);
};

/** Each group has its name in the middle of its tracks. The chosen group and the large groups come first. */
function groupNames(tracks: PlacedTrack[], groups: SoundGroup[], chosen: GroupId | null): GroupName[] {
  const sums = new Map<GroupId, { x: number; y: number; count: number }>();
  for (const { group, x, y } of tracks) {
    if (group == null) continue;
    const sum = sums.get(group) ?? { x: 0, y: 0, count: 0 };
    sums.set(group, { x: sum.x + x, y: sum.y + y, count: sum.count + 1 });
  }
  const rank = (id: GroupId) => (id === chosen ? Infinity : sums.get(id)!.count);
  return groups
    .filter((g) => sums.has(g.id))
    .sort((a, b) => rank(b.id) - rank(a.id))
    .map(({ id, name }) => {
      const { x, y, count } = sums.get(id)!;
      return { id, text: name, x: x / count, y: y / count, state: id === chosen ? 'chosen' : chosen == null ? 'plain' : 'quiet' };
    });
}

type Latest = Props & { byId: Map<TrackId, Track>; lassoOn: boolean };

/** Connects the gestures on the map with the stage and the view. Returns a function that stops them. */
function connect(
  stage: Stage,
  paper: HTMLCanvasElement,
  latest: { current: Latest },
  setHovered: (hovered: Hovered | null) => void,
  setLassoOn: (on: boolean) => void,
) {
  let under: TrackId | null = null;
  const point = (hit: Hit) => {
    paper.style.cursor = latest.current.lassoOn ? '' : hit ? 'pointer' : stage.camera().zoom > 1 ? 'grab' : 'default';
    const id = hit?.kind === 'track' ? hit.id : null;
    if (id === under) return;
    under = id;
    const track = id ? latest.current.byId.get(id) : undefined;
    setHovered(isPlaced(track) ? { track, at: toScreen(stage.camera(), stage.size(), track), room: stage.size() } : null);
    if (track) player.prepare(track);
  };
  const move = (change: () => void) => {
    point(null);
    change();
  };
  return listenToGestures(paper, {
    onPoint: (at) => point(at && stage.hit(at)),
    onClick(at) {
      const hit = stage.hit(at);
      const track = hit?.kind === 'track' ? latest.current.byId.get(hit.id) : undefined;
      if (hit?.kind === 'group') latest.current.onGroup(hit.id);
      if (track) latest.current.onTrack(track);
    },
    onDoubleClick: (at) => !stage.hit(at) && stage.look(WHOLE, true),
    onPan: (dx, dy) => move(() => stage.look(panBy(stage.camera(), stage.size(), dx, dy))),
    onZoom: (at, factor) => move(() => stage.look(zoomAt(stage.camera(), stage.size(), at, factor))),
    startsLasso: (event) => event.shiftKey || latest.current.lassoOn,
    onLasso(line, state, add) {
      point(null);
      stage.show({ lasso: state === 'draws' ? line : [] });
      if (state !== 'ready') return;
      latest.current.onSelect(stage.tracksInside(line), add);
      setLassoOn(false);
    },
  });
}
