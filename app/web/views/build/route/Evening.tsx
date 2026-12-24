import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { clock } from '../../../../core/bars';
import { energyPlaces } from '../../../../core/energy';
import type { Graph } from '../../../../core/graph';
import { lengthOf, timesOf } from '../../../../core/route';
import { apply, routeOf } from '../../../../core/session';
import type { SessionState, Track, TrackId } from '../../../../core/types';
import './Evening.css';
import { createEvening, HIGH, LOW, type Evening as Stage, type EveningContent, type EveningSong } from './eveningStage';
import { usePlan, type Planning } from './planning';
import { m } from '../../../words';

interface EveningProps {
  state: SessionState;
  byId: ReadonlyMap<TrackId, Track>;
  graph: Graph;
  focus: TrackId | null;
  /** The songs that the route comes from, between calm and strong. Without it, the songs of the set. */
  pool?: Track[];
  /** With this, the energy line shows, and the person can drag it. The route follows. */
  planning: Planning | null;
  onSong(id: TrackId): void;
  onPhase(name: string): void;
}

/** The route over the time of the evening. */
export function Evening({ state, byId, graph, focus, pool, planning, onSong, onPhase }: EveningProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [under, setUnder] = useState<{ song: EveningSong; part: number } | null>(null);
  const places = useMemo(() => energyPlaces(pool ?? state.set.flatMap((s) => byId.get(s.id) ?? [])), [pool, state.set, byId]);
  const line = usePlan(planning).wish.energy;

  const onSongNow = useEffectEvent(onSong);
  const onPhaseNow = useEffectEvent(onPhase);
  const shape = useEffectEvent((energy: number[], isDone: boolean) => planning?.shape({ energy }, isDone));
  useEffect(() => {
    const made = createEvening(canvas.current!, { onSong: (id) => onSongNow(id), onPhase: (name) => onPhaseNow(name), onShape: (energy, isDone) => shape(energy, isDone) });
    stage.current = made;
    return () => made.dispose();
  }, []);

  useEffect(() => {
    // A drag does not wait for React: each new route goes directly into the picture.
    const show = () => {
      const plan = planning?.now();
      const planned = plan?.route ? apply(state, { type: 'route', ids: plan.route }) : state;
      stage.current!.show(eveningOf(planned, byId, graph, places, plan?.wish.energy ?? null, focus));
    };
    show();
    return planning?.subscribe(show);
  }, [state, byId, graph, places, planning, focus]);

  return (
    <div className="evening" data-shaping={planning ? '' : undefined}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={m.build_energy_picture()}
        onPointerMove={({ nativeEvent: { offsetX, target, pointerType } }) => {
          const song = pointerType === 'mouse' && !planning ? stage.current!.songAt(offsetX) : null;
          setUnder(song && { song, part: offsetX / (target as HTMLElement).clientWidth });
        }}
        onPointerLeave={() => setUnder(null)}
      />
      {planning && (
        <>
          <small className="evening-high">{m.build_energy_high()}</small>
          <small className="evening-low">{m.build_energy_low()}</small>
          <div className="evening-keys">
            {line.map((place, i) => (
              <input
                key={i}
                type="range"
                min={LOW}
                max={HIGH}
                step={0.5}
                value={place}
                aria-label={m.build_energy_at({ percent: Math.round((i / (line.length - 1)) * 100) })}
                onChange={(event) => planning.shape({ energy: planning.now().wish.energy.with(i, event.target.valueAsNumber) }, true)}
              />
            ))}
          </div>
        </>
      )}
      {under && (
        <span className="evening-tip cut" style={under.part < 0.5 ? { left: `calc(${under.part * 100}% + 14px)` } : { right: `calc(${(1 - under.part) * 100}% + 14px)` }}>
          {clock(under.song.start)} {under.song.track.title}
        </span>
      )}
    </div>
  );
}

function eveningOf(state: SessionState, byId: ReadonlyMap<TrackId, Track>, graph: Graph, places: ReadonlyMap<TrackId, number>, line: number[] | null, focus: TrackId | null): EveningContent {
  const items = routeOf(state.set).filter((s) => byId.has(s.id));
  const stops = timesOf(items.map((s) => byId.get(s.id)!), graph);
  const songs = stops.map((stop, i) => ({
    track: stop.track,
    place: places.get(stop.track.id)!,
    start: stop.start,
    end: stop.end,
    isLinked: !!graph.link(stop.track.id, stops[i + 1]?.track.id),
  }));
  const phases = state.phases.flatMap((name) => {
    const own = songs.filter((_, i) => items[i].phase === name);
    const next = songs[songs.indexOf(own.at(-1)!) + 1];
    return own.length ? [{ name, from: own[0].start, to: next?.start ?? own.at(-1)!.end }] : [];
  });
  return { songs, phases, length: lengthOf(stops), line, focus };
}
