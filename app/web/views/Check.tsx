import { useEffect } from 'react';
import { api } from '../api';
import { registerKeys } from '../Help';
import { player } from '../player';
import { attempt } from '../notice';
import { useStore } from '../store';
import { m } from '../words';
import { Accuracy } from './check/Accuracy';
import { Question } from './check/Question';
import { countAnswers } from './check/probe';
import { RoundEnd } from './check/RoundEnd';
import { useRound } from './check/useRound';
import './Check.css';
import { JobProgress } from './collect/JobProgress';
import { useJobEnd } from './collect/useJobEnd';

registerKeys('check', [
  { keys: 'Space', text: m.check_key_play },
  { keys: 'Y, N, S', text: m.check_key_answer },
  { keys: 'A, B', text: m.check_key_ab },
  { keys: 'Left, Right', text: m.check_key_questions },
  { keys: '1, 2, 3, 4', text: m.check_key_section, sometimes: true },
  { keys: 'Cmd Z', text: m.check_key_undo },
]);

/** One question at a time, and next to it the numbers that show how good the analysis is. */
export function Check() {
  const open = useRound();
  const { round, index, error, goTo, goBack, reload } = open;
  useJobEnd(() => void reload());
  // The deck is not on this screen, so nothing could stop its sound.
  useEffect(() => player.stop(), []);
  useEffect(() => {
    // The undo of the session would change the set, and the person does not see it here.
    const press = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z' || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.shiftKey) goBack();
    };
    addEventListener('keydown', press, true);
    return () => removeEventListener('keydown', press, true);
  }, [goBack]);

  if (round === undefined || error) {
    return (
      <div className="view check-start">
        {error ? (
          <>
            <h2>{m.check_load_failed()}</h2>
            <p>{error}</p>
            <button className="go" onClick={() => void reload()}>{m.app_try_again()}</button>
          </>
        ) : (
          <p className="dim" role="status">{m.check_loading()}</p>
        )}
      </div>
    );
  }
  if (!round?.probes.length) return <NoRound />;
  return (
    <div className="view two check">
      {index < round.probes.length ? <Question {...open} round={round} /> : <RoundEnd round={round} goTo={goTo} correct={open.correct} />}
      <Accuracy moment={`${round.number} ${countAnswers(round).open === 0}`} />
    </div>
  );
}

function NoRound() {
  const job = useStore((s) => s.job);
  return (
    <div className="view check-start">
      <h2>{m.check_start_title()}</h2>
      <p>{m.check_start_text()}</p>
      {job?.job === 'round' && job.running ? (
        <JobProgress job={job} title={m.check_first_round_busy()} />
      ) : (
        <button className="go" disabled={job?.running} onClick={() => void attempt(() => api.startJob('round'))}>{m.check_first_round()}</button>
      )}
    </div>
  );
}
