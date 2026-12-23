import { IconChevronRight } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { barAt, barTime, clock } from '../../../core/bars';
import type { ExportRun, HiddenTag as Tag, Track, TrackDetail } from '../../../core/types';
import { api } from '../../api';
import { COLOR } from '../../draw/strip';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { dateText, m, numberText } from '../../words';
import { LABEL_NAMES } from '../../wave/look';

/** What the hidden tag of the loaded track contains, in readable form. `runs` are the writes that can change it. */
export function HiddenTag({ runs }: { runs: ExportRun[] }) {
  const [open, setOpen] = useState(false);
  const track = useStore((s) => s.byId.get(s.current ?? ''));
  if (!track) return null;
  return (
    <details className="hidden-tag" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <IconChevronRight size={18} stroke={1.75} aria-hidden />
        <span className="cut">{m.export_tag_of({ title: track.title })}</span>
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
  if (track.missing) return <p className="dim">{m.export_tag_missing_file()}</p>;
  if (!detail) return <p className="dim">{m.export_tag_reading()}</p>;
  if (!detail.hiddenTag) return <p className="dim">{m.export_tag_none()}</p>;
  return <Readable tag={detail.hiddenTag} />;
}

const FROM = { analysis: m.export_from_analysis, virtualdj: m.export_from_virtualdj, person: m.export_from_you };
const RATING = { 1: m.export_rating_works, 2: m.export_rating_good, 3: m.export_rating_great };

function Readable({ tag }: { tag: Tag }) {
  const byId = useStore((s) => s.byId);
  const facts: [string, string | null][] = [
    [m.export_tag_written(), dateText(new Date(tag.written), { dateStyle: 'medium', timeStyle: 'short' })],
    [m.deck_tempo(), m.export_tag_tempo_value({
      bpm: Math.round(tag.grid.bpm * 100) / 100,
      seconds: numberText(tag.grid.firstDownbeat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      source: FROM[tag.from.grid](),
    })],
    [m.export_tag_sections(), FROM[tag.from.sections]()],
    [m.export_key(), tag.key],
    [m.explore_measure_energy(), tag.energy == null ? null : String(tag.energy)],
    [m.export_phase(), tag.phase],
    [m.deck_tags(), tag.tags.map((t) => `#${t}`).join(' ') || null],
  ];
  return (
    <>
      <dl>
        {facts.map(([name, value], i) => (
          <div key={i}>
            <dt>{name}</dt>
            <dd>{value ?? <span className="dim">{m.export_not_set()}</span>}</dd>
          </div>
        ))}
      </dl>
      <table>
        <thead>
          <tr>
            <th scope="col">{m.deck_section()}</th>
            <th scope="col">{m.export_start()}</th>
            <th scope="col">{m.export_bars()}</th>
            <th scope="col">{m.explore_measure_energy()}</th>
          </tr>
        </thead>
        <tbody>
          {tag.sections.map((s) => (
            <tr key={s.start}>
              <td><i style={{ background: COLOR[s.label] }} /> {LABEL_NAMES[s.label]()}</td>
              <td>{clock(barTime(tag.grid, s.start))}</td>
              <td>{s.end - s.start}</td>
              <td>{Math.round(s.energy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {tag.links.length > 0 && (
        <>
          <h4>{m.export_mixes_into()}</h4>
          <ul>
            {tag.links.map((link) => (
              <li key={link.to}>
                {byId.get(link.to)?.title ?? m.export_unknown_link()}
                <small className="dim">
                  {[RATING[link.rating](), link.out != null && m.export_mix_out({ bar: Math.round(barAt(tag.grid, link.out)) + 1 }), link.note].filter(Boolean).join(', ')}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
