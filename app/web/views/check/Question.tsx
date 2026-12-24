import { IconArrowLeft, IconArrowRight, IconPlayerPlayFilled, IconPlayerStopFilled } from '@tabler/icons-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Probe } from '../../../core/types';
import { clipUrl } from '../../api';
import { player, usePlaying } from '../../player';
import { sourceOf, useStore } from '../../store';
import { prefetch } from '../../trackDetail';
import { LABEL_NAMES } from '../../wave/look';
import { m, textOf } from '../../words';
import { Picture } from './Picture';
import { answeredLabel, barAnswer, isAboutGrid, keyOf, otherLabels } from './probe';
import { useChoice } from './useChoice';
import { DOUBLE_PRESS, type OpenRound } from './useRound';

/** The next question loads when the person stays this long, not while the person goes through many questions, in milliseconds. */
const REST = 300;
/** Names of keys on the keyboard. */
const SPACE = 'Space';
const ESCAPE = 'Esc';

function excerptUrl(probe: Probe, play: Probe['plays'][number], clicks: boolean): string {
  const url = clipUrl(probe.track, play.start, play.end, clicks || isAboutGrid(probe));
  return play.clickShift ? `${url}&shift=${play.clickShift}` : url;
}

export function Question({ round, index, goTo, answer, correct, takeLate }: OpenRound & { round: NonNullable<OpenRound['round']> }) {
  const probe = round.probes[index];
  // The question is about the analysis, so the edits of the person do not count here.
  const track = useStore(() => sourceOf(probe.track));
  const sound = usePlaying();
  const [wanted, setWanted] = useState(0);
  const [clicks, setClicks] = useChoice('clicks', false);
  const [naming, setNaming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownAt = useRef(0);
  const heard = useRef(false);

  const isPlaying = sound.mode === 'clip' && sound.playing && sound.id === probe.track;
  const names = otherLabels(probe);
  const named = answeredLabel(probe.answer);
  const [first, second] = probe.plays;

  const play = (n: number, onEnd?: () => void) => {
    if (!track) return;
    heard.current = true;
    setWanted(n);
    player.playClip(track.id, excerptUrl(probe, probe.plays[n], clicks), probe.plays[n].start, onEnd);
  };
  const playAll = () => play(0, second && (() => play(1)));

  const isNew = () => performance.now() - shownAt.current < DOUBLE_PRESS;
  const accept = (value: string) => {
    if (value === 'no' && names.length && !naming) {
      goTo(index); // The answer before must not go to the next question while the person selects the name.
      return setNaming(true);
    }
    setNaming(false);
    answer(value);
  };
  const give = (value: string) => void (isNew() ? correct(keyOf(value)) : accept(value));

  useEffect(() => {
    shownAt.current = performance.now();
    setNaming(false);
    heading.current?.focus({ preventScroll: true });
    // After the person played one question, the next one plays at once.
    if (heard.current) playAll();
    const late = takeLate();
    if (late) accept(late);
    const next = round.probes[index + 1];
    const load = setTimeout(() => {
      if (!next) return;
      prefetch(next.track);
      void fetch(excerptUrl(next, next.plays[0], clicks)).catch(() => undefined);
    }, REST);
    return () => {
      clearTimeout(load);
      if (player.state().mode === 'clip') player.stop();
    };
    // Only a different question starts this work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [probe.id]);

  /** After a click with the mouse, the next Space plays. It does not press the same control again. */
  const releaseFocus = (event: MouseEvent) => event.detail > 0 && heading.current?.focus({ preventScroll: true });

  const press = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || target.closest('dialog, select, textarea, input:not([type="checkbox"])')) return;
    const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
    const option = probe.options.find(({ value }) => keyOf(value) === key);
    const name = naming ? names[Number(key) - 1] : undefined;
    if (key === ' ') {
      if (target.closest('button, input')) return;
      if (isPlaying) player.stop();
      else playAll();
    } else if (target.role === 'slider' && ['ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) return;
    else if (key === 'ArrowLeft' && index > 0) goTo(index - 1);
    else if (key === 'ArrowRight') goTo(index + 1);
    else if (key === 'Escape' && naming) setNaming(false);
    else if (name) give(`is:${name}`);
    else if (option) give(option.value);
    else if (!correct(key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const latest = useRef(press);
  useEffect(() => void (latest.current = press));
  useEffect(() => {
    const listen = (event: KeyboardEvent) => latest.current(event);
    addEventListener('keydown', listen, true);
    return () => removeEventListener('keydown', listen, true);
  }, []);

  return (
    <section className="question" aria-label={m.check_question()} onClick={releaseFocus}>
      <div className="question-place">
        <button className="icon" aria-label={m.check_previous_question()} title={m.check_previous_question_key()} disabled={!index} onClick={() => goTo(index - 1)}>
          <IconArrowLeft size={18} stroke={1.75} />
        </button>
        <span>{m.check_question_place({ number: index + 1, total: round.probes.length })}</span>
        <button className="icon" aria-label={m.check_next_question()} title={m.check_next_question_key()} onClick={() => goTo(index + 1)}>
          <IconArrowRight size={18} stroke={1.75} />
        </button>
        <ol className="question-steps" aria-hidden>
          {round.probes.map((p, i) => <li key={p.id} data-done={p.answer != null} data-now={i === index} />)}
        </ol>
      </div>
      <div className="question-ask">
        <h2 ref={heading} tabIndex={-1} aria-live="polite">{naming ? m.check_which_section() : textOf(probe.prompt)}</h2>
        <small className="cut" title={probe.title}>{probe.title}</small>
      </div>
      {track ? (
        <Picture key={probe.id} probe={probe} track={track} playing={isPlaying ? wanted : null} onBar={(bar) => { if (!isNew()) accept(barAnswer(probe, track.grid, bar)); }} />
      ) : (
        <NoTrack />
      )}
      <div className="row question-sound">
        {probe.plays.map((p, n) => {
          const on = isPlaying && wanted === n;
          const name = second ? m.check_play_one({ name: p.id.toUpperCase() }) : m.deck_play();
          return (
            <button key={p.id} className={p === first ? 'go question-play' : 'question-play'} disabled={!track} onClick={() => (on ? player.stop() : play(n))}>
              {on ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
              {on ? m.deck_stop() : name}
              {n === 0 && <kbd>{SPACE}</kbd>}
            </button>
          );
        })}
        <label className="check">
          <input type="checkbox" checked={clicks || isAboutGrid(probe)} disabled={isAboutGrid(probe)} onChange={(e) => setClicks(e.target.checked)} />
          {m.check_clicks()}
        </label>
      </div>
      {naming ? (
        <div className="question-answers names" role="group" aria-label={m.deck_section_name()}>
          {names.map((label, i) => (
            <button key={label} aria-pressed={named === label} onClick={() => give(`is:${label}`)}>
              <i style={{ background: `var(--${label})` }} />{LABEL_NAMES[label]()}<kbd>{i + 1}</kbd>
            </button>
          ))}
          <button aria-pressed={probe.answer === 'no'} onClick={() => give('no')}>{m.check_none()}<kbd>N</kbd></button>
        </div>
      ) : (
        <div className="question-answers" role="group" aria-label={m.check_your_answer()}>
          {probe.options.map((option) => (
            <button key={option.value} aria-pressed={probe.answer === option.value || (option.value === 'no' && named != null)} onClick={() => give(option.value)}>
              {option.value === 'no' && named ? m.check_no_but({ section: LABEL_NAMES[named]() }) : textOf(option.label)}
              {keyOf(option.value) && <kbd>{keyOf(option.value)}</kbd>}
            </button>
          ))}
        </div>
      )}
      <small className="question-hint">
        {naming ? <button className="quiet" onClick={() => setNaming(false)}>{m.check_back_to_question()}<kbd>{ESCAPE}</kbd></button> : hintOf(probe)}
      </small>
    </section>
  );
}

function hintOf(probe: Probe): string {
  if (isAboutGrid(probe)) return m.check_hint_grid();
  if (probe.question === 'locate') return m.check_hint_locate();
  return probe.tap ? m.check_hint_tap() : '';
}

function NoTrack() {
  return <div className="excerpt well excerpt-empty"><p className="dim">{m.check_no_track()}</p></div>;
}
