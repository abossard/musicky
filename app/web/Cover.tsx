import { useState } from 'react';
import type { Section, TrackId } from '../core/types';
import { coverUrl } from './api';
import './Cover.css';
import { COLOR } from './draw/strip';
import { useStore } from './store';

/** Tracks without a picture. The browser asks only once for each. */
const without = new Set<TrackId>();

/** The picture of a track. A track without a picture shows its sections. `size` is in CSS pixels. */
export function Cover({ id, size }: { id: TrackId; size: number }) {
  return (
    <span className="cover" style={{ width: size, height: size }} aria-hidden="true">
      <Picture key={id} id={id} size={size} />
    </span>
  );
}

function Picture({ id, size }: { id: TrackId; size: number }) {
  const [empty, setEmpty] = useState(without.has(id));
  const sections = useStore((s) => s.byId.get(id)?.sections);
  if (empty) return <Sections sections={sections ?? []} />;
  const fail = () => {
    without.add(id);
    setEmpty(true);
  };
  return <img src={coverUrl(id)} width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false} onError={fail} />;
}

function Sections({ sections }: { sections: Section[] }) {
  const bars = sections[sections.length - 1]?.end ?? 1;
  return (
    <svg viewBox={`0 0 ${bars} 10`} preserveAspectRatio="none">
      {sections.map((s) => (
        <rect key={s.start} x={s.start} width={s.end - s.start} y={10 - s.energy * 0.7} height={s.energy * 0.7} fill={COLOR[s.label]} />
      ))}
    </svg>
  );
}
