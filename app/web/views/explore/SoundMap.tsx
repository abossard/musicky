import { IconFocusCentered, IconLasso, IconMinus, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Track, TrackId } from '../../../core/types';
import { player, usePlaying } from '../../player';
import { useStore } from '../../store';
import { toScreen, WHOLE, zoomAt, type Point, type Size } from './camera';
import { HoverCard } from './HoverCard';
import { watchMap } from './mapGestures';
import type { TrackDot } from './painter';
import { createStage, type Stage } from './stage';
import { MEASURES, toneScale, type Measure } from './tone';
import { m } from '../../words';

interface Props {
  tracks: Track[];
  /** The tracks that match the search and the folders. All others are faint. */
  shown: ReadonlySet<TrackId>;
  selected: ReadonlySet<TrackId>;
  measure: Measure;
  onMeasure(measure: Measure): void;
  /** The track under the pointer in the list. */
  pointed: TrackId | null;
  onTrack(track: Track): void;
  onChoose(id: TrackId): void;
  onSelect(ids: TrackId[], add: boolean): void;
}

type PlacedTrack = Track & Point;
/** The track under the pointer, where its dot or its cover is, and the size of the map. */
type Hovered = { track: PlacedTrack; at: Point; radius: number; room: Size };
const isPlaced = (track: Track | undefined): track is PlacedTrack => track?.x != null && track.y != null;

/** The pointer has this time to go from a dot to its card. */
const TO_THE_CARD = 140;
/** The view stays the same when the person goes to a different step and comes back. */
let lastCamera = WHOLE;

export function SoundMap(props: Props) {
  const { tracks, shown, selected, measure, onMeasure, pointed } = props;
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
  const leaving = useRef(0);
  const isOnCard = useRef(false);

  const placed = useMemo(() => tracks.filter(isPlaced), [tracks]);
  const scale = useMemo(() => toneScale(tracks, measure), [tracks, measure]);
  const dots = useMemo(
    (): TrackDot[] =>
      placed.map((t) => ({ id: t.id, title: t.title, cover: t.cover, x: t.x, y: t.y, tone: scale.tone(t), look: selected.has(t.id) ? 'chosen' : shown.has(t.id) ? 'plain' : 'faint' })),
    [placed, scale, shown, selected],
  );

  // The gestures always use the newest properties and state.
  const latest = useRef({ ...props, byId, lassoOn });
  useEffect(() => void (latest.current = { ...props, byId, lassoOn }));

  useEffect(() => {
    const made = createStage(canvas.current!, paper.current!, lastCamera);
    if (!made) return setUsable(false);
    stage.current = made;
    const stop = watchMap(made, paper.current!, {
      onHover(id, isOnItsWay) {
        // The card can hear about the pointer before the map does.
        if (isOnCard.current && isOnItsWay) return;
        clearTimeout(leaving.current);
        const track = id ? latest.current.byId.get(id) : undefined;
        if (!track && isOnItsWay) leaving.current = window.setTimeout(() => setHovered(null), TO_THE_CARD);
        else setHovered(isPlaced(track) ? { track, at: toScreen(made.camera(), made.size(), track), radius: made.radiusOf(track.id), room: made.size() } : null);
        if (track) player.prepare(track);
      },
      onTap(id) {
        const track = id ? latest.current.byId.get(id) : undefined;
        if (track) latest.current.onTrack(track);
      },
      onChoose: (id) => latest.current.onChoose(id),
      onLasso(ids, add) {
        latest.current.onSelect(ids, add);
        setLassoOn(false);
      },
      drawsLasso: () => latest.current.lassoOn,
    });
    return () => {
      lastCamera = made.camera();
      stop();
      made.dispose();
      clearTimeout(leaving.current);
      stage.current = null;
    };
  }, []);

  useEffect(() => stage.current?.show({ dots }), [dots]);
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
    if (isPlaced(track)) stage.current?.[follows ? 'follow' : 'visit'](track);
  }, [current, follows]);
  useEffect(() => {
    if (follows) return () => stage.current?.follow(null);
  }, [follows]);

  useEffect(() => {
    if (!lassoOn) return;
    const cancel = (event: KeyboardEvent) => event.key === 'Escape' && setLassoOn(false);
    addEventListener('keydown', cancel);
    return () => removeEventListener('keydown', cancel);
  }, [lassoOn]);

  const pointAtCard = (isOn: boolean) => {
    isOnCard.current = isOn;
    clearTimeout(leaving.current);
    if (!isOn) setHovered(null);
  };

  const zoom = (factor: number) => {
    const { camera, size, look } = stage.current!;
    look(zoomAt(camera(), size(), { x: size().width / 2, y: size().height / 2 }, factor), true);
  };
  const measures = (Object.keys(MEASURES) as Measure[]).filter((name) => name !== 'vocals' || tracks.some((t) => t.vocals != null));

  if (!usable) return <p className="map-empty">{m.explore_no_webgl()}</p>;
  return (
    <div className="sound-map">
      <canvas ref={canvas} aria-hidden="true" />
      <canvas ref={paper} className="paper" role="img" aria-label={m.explore_map_description()} />
      <div className="map-tools">
        <div className="segments" role="group" aria-label={m.explore_brightness()}>
          {measures.map((measureName) => (
            <button key={measureName} aria-pressed={measureName === measure} onClick={() => onMeasure(measureName)}>{MEASURES[measureName]()}</button>
          ))}
        </div>
        <Legend low={scale.low} high={scale.high} />
        <div className="row push">
          <button className="icon" aria-pressed={lassoOn} aria-label={m.explore_lasso()} title={m.explore_lasso_title()} onClick={() => setLassoOn(!lassoOn)}>
            <IconLasso size={18} stroke={1.75} />
          </button>
          <button className="icon map-zoom" aria-label={m.explore_zoom_out()} title={m.explore_zoom_out()} onClick={() => zoom(1 / 1.6)}><IconMinus size={18} stroke={1.75} /></button>
          <button className="icon map-zoom" aria-label={m.explore_zoom_in()} title={m.explore_zoom_in()} onClick={() => zoom(1.6)}><IconPlus size={18} stroke={1.75} /></button>
          <button className="icon" aria-label={m.explore_full_map()} title={m.explore_full_map()} onClick={() => stage.current!.look(WHOLE, true)}>
            <IconFocusCentered size={18} stroke={1.75} />
          </button>
        </div>
      </div>
      {hovered && <HoverCard {...hovered} onEnter={() => pointAtCard(true)} onLeave={() => pointAtCard(false)} />}
    </div>
  );
}

function Legend({ low, high }: { low: string; high: string }) {
  return (
    <small className="tone-legend" aria-hidden="true">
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
