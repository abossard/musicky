import { IconArrowLeft, IconArrowRight, IconPlayerPlayFilled, IconPlayerStopFilled } from '@tabler/icons-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Probe } from '../../../core/types';
import { clipUrl } from '../../api';
import { player, usePlaying } from '../../player';
import { useStore } from '../../store';
import { prefetch } from '../../trackDetail';
import { Picture } from './Picture';
import { answeredLabel, barAnswer, isAboutGrid, keyOf, otherLabels, textOf } from './probe';
import { useChoice } from './useChoice';
import type { OpenRound } from './useRound';

/** Two quick presses of the same answer must not answer the next question, in milliseconds. */
const DOUBLE_PRESS = 300;
/** The next question loads when the person stays this long, not while the person goes through many questions, in milliseconds. */
const REST = 300;

function excerptUrl(probe: Probe, play: Probe['plays'][number], clicks: boolean): string {
  const url = clipUrl(probe.track, play.start, play.end, clicks || isAboutGrid(probe));
  return play.clickShift ? `${url}&shift=${play.clickShift}` : url;
}

export function Question({ round, index, goTo, answer }: OpenRound & { round: NonNullable<OpenRound['round']> }) {
  const probe = round.probes[index];
  const track = useStore((s) => s.byId.get(probe.track));
  const sound = usePlaying();
  const [wanted, setWanted] = useState(0);
  const [clicks, setClicks] = useChoice('clicks', false);
  const [follow, setFollow] = useChoice('follow', true);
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

  const give = (value: string) => {
    if (performance.now() - shownAt.current < DOUBLE_PRESS) return;
    if (value === 'no' && names.length && !naming) return setNaming(true);
    setNaming(false);
    answer(value);
  };

  useEffect(() => {
    shownAt.current = performance.now();
    setNaming(false);
    heading.current?.focus({ preventScroll: true });
    if (heard.current && follow) playAll();
    heard.current = false;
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
    else return;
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
    <section className="question" aria-label="Question" onClick={releaseFocus}>
      <div className="question-place">
        <button className="icon" aria-label="Question before" title="Question before (left key)" disabled={!index} onClick={() => goTo(index - 1)}>
          <IconArrowLeft size={18} stroke={1.75} />
        </button>
        <span>Question {index + 1} of {round.probes.length}</span>
        <button className="icon" aria-label="Next question" title="Next question (right key)" onClick={() => goTo(index + 1)}>
          <IconArrowRight size={18} stroke={1.75} />
        </button>
        <ol className="question-steps" aria-hidden>
          {round.probes.map((p, i) => <li key={p.id} data-done={p.answer != null} data-now={i === index} />)}
        </ol>
      </div>
      <div className="question-ask">
        <h2 ref={heading} tabIndex={-1} aria-live="polite">{naming ? 'What is it then?' : probe.prompt}</h2>
        <small className="cut" title={probe.title}>{probe.title}</small>
      </div>
      {track ? (
        <Picture key={probe.id} probe={probe} track={track} playing={isPlaying ? wanted : null} onBar={(bar) => give(barAnswer(probe, track.grid, bar))} />
      ) : (
        <NoTrack />
      )}
      <div className="row question-sound">
        {probe.plays.map((p, n) => {
          const on = isPlaying && wanted === n;
          const name = second ? `Play ${p.id.toUpperCase()}` : 'Play';
          return (
            <button key={p.id} className={p === first ? 'go question-play' : 'question-play'} disabled={!track} onClick={() => (on ? player.stop() : play(n))}>
              {on ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
              {on ? 'Stop' : name}
              {n === 0 && <kbd>Space</kbd>}
            </button>
          );
        })}
      </div>
      <div className="row question-choices">
        <label className="check">
          <input type="checkbox" checked={clicks || isAboutGrid(probe)} disabled={isAboutGrid(probe)} onChange={(e) => setClicks(e.target.checked)} />
          Click on each beat
        </label>
        <label className="check">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Play the next question at once
        </label>
      </div>
      {naming ? (
        <div className="question-answers names" role="group" aria-label="The name of this part">
          {names.map((label, i) => (
            <button key={label} aria-pressed={named === label} onClick={() => give(`is:${label}`)}>
              <i style={{ background: `var(--${label})` }} />{label}<kbd>{i + 1}</kbd>
            </button>
          ))}
          <button aria-pressed={probe.answer === 'no'} onClick={() => give('no')}>None of these<kbd>N</kbd></button>
        </div>
      ) : (
        <div className="question-answers" role="group" aria-label="Your answer">
          {probe.options.map((option) => (
            <button key={option.value} aria-pressed={probe.answer === option.value || (option.value === 'no' && named != null)} onClick={() => give(option.value)}>
              {option.value === 'no' && named ? `No, ${named}` : textOf(option)}
              {keyOf(option.value) && <kbd>{keyOf(option.value)}</kbd>}
            </button>
          ))}
        </div>
      )}
      <small className="question-hint">
        {naming ? <button className="quiet" onClick={() => setNaming(false)}>Go back to the question<kbd>Esc</kbd></button> : hintOf(probe)}
      </small>
    </section>
  );
}

function hintOf(probe: Probe): string {
  if (isAboutGrid(probe)) return 'The strong click must be on the first beat of the bar.';
  if (probe.question === 'locate') return 'Select the bar in the picture.';
  return probe.tap ? 'Or select the bar in the picture where it starts.' : '';
}

function NoTrack() {
  return <div className="excerpt well excerpt-empty"><p className="dim">This track is not in the library now. Answer with "I cannot tell", or go to the next question.</p></div>;
}
