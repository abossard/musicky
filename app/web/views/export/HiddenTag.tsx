import { IconChevronRight } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { barAt, barTime, clock } from '../../../core/bars';
import type { ExportRun, HiddenTag as Tag, Track, TrackDetail } from '../../../core/types';
import { api } from '../../api';
import { COLOR } from '../../draw/strip';
import { attempt } from '../../notice';
import { useStore } from '../../store';

/** What the hidden tag of the loaded track contains, in readable form. `runs` are the writes that can change it. */
export function HiddenTag({ runs }: { runs: ExportRun[] }) {
  const [open, setOpen] = useState(false);
  const track = useStore((s) => s.byId.get(s.current ?? ''));
  if (!track) return null;
  return (
    <details className="hidden-tag" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <IconChevronRight size={18} stroke={1.75} aria-hidden />
        <span className="cut">Hidden tag of “{track.title}”</span>
      </summary>
      {open && <Content key={track.id} track={track} runs={runs} />}
    </details>
  );
}

function Content({ track, runs }: { track: Track; runs: ExportRun[] }) {
  const [detail, setDetail] = useState<TrackDetail>();
  useEffect(() => {
    let wanted = true;
    void attempt(() => api.track(track.id)).then((found) => wanted && found && setDetail(found));
    return () => void (wanted = false);
  }, [track.id, runs]);
  if (track.missing) return <p className="dim">The file is not at its place, so Musicky cannot read the tag.</p>;
  if (!detail) return <p className="dim">Musicky reads the file.</p>;
  if (!detail.hiddenTag) return <p className="dim">This file has no hidden tag yet. A write adds it.</p>;
  return <Readable tag={detail.hiddenTag} />;
}

const FROM = { analysis: 'from the analysis', virtualdj: 'from VirtualDJ', person: 'changed by you' };
const RATING = { 1: 'works', 2: 'good', 3: 'magic' };

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function Readable({ tag }: { tag: Tag }) {
  const byId = useStore((s) => s.byId);
  const facts: [string, string | null][] = [
    ['Written', day.format(new Date(tag.written))],
    ['Tempo', `${Math.round(tag.grid.bpm * 100) / 100} BPM, bar 1 at ${tag.grid.firstDownbeat.toFixed(2)} seconds, ${FROM[tag.from.grid]}`],
    ['Sections', FROM[tag.from.sections]],
    ['Key', tag.key],
    ['Energy', tag.energy == null ? null : String(tag.energy)],
    ['Phase', tag.phase],
    ['Sound group', tag.group],
    ['Tags', tag.tags.map((t) => `#${t}`).join(' ') || null],
  ];
  return (
    <>
      <dl>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value ?? <span className="dim">not set</span>}</dd>
          </div>
        ))}
      </dl>
      <table>
        <thead>
          <tr>
            <th scope="col">Section</th>
            <th scope="col">Start</th>
            <th scope="col">Bars</th>
            <th scope="col">Energy</th>
          </tr>
        </thead>
        <tbody>
          {tag.sections.map((s) => (
            <tr key={s.start}>
              <td><i style={{ background: COLOR[s.label] }} /> {s.label}</td>
              <td>{clock(barTime(tag.grid, s.start))}</td>
              <td>{s.end - s.start}</td>
              <td>{Math.round(s.energy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {tag.links.length > 0 && (
        <>
          <h4>Goes well into</h4>
          <ul>
            {tag.links.map((link) => (
              <li key={link.to}>
                {byId.get(link.to)?.title ?? 'A song that is not in this library'}
                <small className="dim">
                  {[RATING[link.rating], link.out != null && `from bar ${Math.round(barAt(tag.grid, link.out)) + 1}`, link.note].filter(Boolean).join(', ')}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
