import { useState } from 'react';
import type { Section, TrackId } from '../core/types';
import { coverUrl } from './api';
import { openCover } from './artist/open';
import './Cover.css';
import { COLOR } from './draw/strip';
import { useStore } from './store';
import { m } from './words';

/** The picture of a track. A track without a picture shows its sections. `size` is in CSS pixels. With `opens`, a click shows it large. */
export function Cover({ id, size, opens = false }: { id: TrackId; size: number; opens?: boolean }) {
  const version = useStore((s) => s.byId.get(id)?.cover);
  const picture = <Picture key={`${id} ${version}`} id={id} size={size} />;
  const style = { width: size, height: size };
  if (opens) return <button className="cover" style={style} aria-label={m.app_cover_open()} title={m.app_cover_open()} onClick={() => openCover(id)}>{picture}</button>;
  return <span className="cover" style={style} aria-hidden="true">{picture}</span>;
}

function Picture({ id, size }: { id: TrackId; size: number }) {
  const track = useStore((s) => s.byId.get(id));
  const [failed, setFailed] = useState(false);
  if (!track?.cover || failed) return <Sections sections={track?.sections ?? []} />;
  return <img src={coverUrl(id, size * devicePixelRatio, track.cover)} width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailed(true)} />;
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
