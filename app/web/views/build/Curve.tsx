import { useCallback, useMemo, useState, type MouseEvent } from 'react';
import type { TrackId } from '../../../core/types';
import { Canvas } from '../../Canvas';
import './Curve.css';
import { curvePoints, drawCurve, nearest } from './drawCurve';
import { minutes, type Part } from './order';

interface CurveProps {
  parts: Part[];
  present: TrackId | null;
  onTrack: (id: TrackId) => void;
  onPhase: (phase: string) => void;
}

/** The energy of the set over its time, with the phases under it. */
export function Curve({ parts, present, onTrack, onPhase }: CurveProps) {
  const [hover, setHover] = useState<TrackId | null>(null);
  const { points, ends, used } = useMemo(() => {
    const seconds = Math.max(1, parts.reduce((sum, p) => sum + p.seconds, 0));
    const used = parts.filter((p) => p.seconds);
    const ends = used.slice(1).map((_, i) => used.slice(0, i + 1).reduce((sum, p) => sum + p.seconds, 0) / seconds);
    return { points: curvePoints(parts.flatMap((p) => p.rows), seconds), ends, used };
  }, [parts]);
  const under = points.find((p) => p.track.id === hover);
  const now = points.find((p) => p.track.id === present);
  const draw = useCallback((canvas: HTMLCanvasElement) => drawCurve(canvas, points, ends, now, under), [points, ends, now, under]);
  const pointAt = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return nearest(points, (event.clientX - box.left) / box.width).track.id;
  };

  if (!points.length) return null;
  return (
    <div className="curve">
      <Canvas
        draw={draw}
        role="img"
        aria-label={`Energy of the set: ${points.map((p) => (p.known ? p.energy : 'unknown')).join(', ')}`}
        onPointerMove={(event) => setHover(pointAt(event))}
        onPointerLeave={() => setHover(null)}
        onClick={(event) => onTrack(pointAt(event))}
      />
      {under && (
        <span className="curve-tip cut" style={under.x < 0.5 ? { left: `calc(${under.x * 100}% + 14px)` } : { right: `calc(${(1 - under.x) * 100}% + 14px)` }}>
          {under.place + 1}. {under.track.title}
        </span>
      )}
      <div className="curve-phases">
        {used.map((p) => (
          <button key={p.phase} className="quiet" style={{ flexGrow: p.seconds }} title={`${p.phase}, ${minutes(p.seconds)}`} onClick={() => onPhase(p.phase)}>
            <span className="cut">
              {p.phase} <small>{minutes(p.seconds)}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
