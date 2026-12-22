import { useEffect } from 'react';
import { api } from '../api';
import { registerKeys } from '../Help';
import { player } from '../player';
import { attempt } from '../notice';
import { goTo as goToStep, useStore } from '../store';
import { Accuracy } from './check/Accuracy';
import { Question } from './check/Question';
import { countAnswers } from './check/probe';
import { RoundEnd } from './check/RoundEnd';
import { useRound } from './check/useRound';
import './Check.css';
import { JobProgress } from './collect/JobProgress';
import { useJobEnd } from './collect/useJobEnd';

registerKeys('check', [
  { keys: 'Space', text: 'Play or stop the excerpt' },
  { keys: 'Y, N, S', text: 'Answer yes, no, or "I cannot tell"' },
  { keys: 'A, B', text: 'Answer with A or B' },
  { keys: 'Left, Right', text: 'Go to the question before or to the next question' },
  { keys: '1, 2, 3, 4', text: 'Name the section after the answer no', sometimes: true },
  { keys: 'Cmd Z', text: 'Go back to your last answer' },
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
            <h2>Musicky cannot get the questions</h2>
            <p>{error}</p>
            <button className="go" onClick={() => void reload()}>Try again</button>
          </>
        ) : (
          <p className="dim" role="status">Musicky gets the questions. After a start, this can take a minute.</p>
        )}
      </div>
    );
  }
  if (!round?.probes.length) return <NoRound />;
  return (
    <div className="view two check">
      {index < round.probes.length ? <Question {...open} round={round} /> : <RoundEnd round={round} goTo={goTo} />}
      <Accuracy moment={`${round.number} ${countAnswers(round).open === 0}`} />
    </div>
  );
}

function NoRound() {
  const job = useStore((s) => s.job);
  const empty = useStore((s) => !s.library.tracks.length);
  return (
    <div className="view check-start">
      <h2>Help Musicky to hear like you</h2>
      <p>Musicky plays short parts of your tracks and asks a question about each. Your answers show how often it is right, and they make it better.</p>
      {empty ? (
        <button className="go" onClick={() => goToStep('collect')}>Add music first</button>
      ) : job?.job === 'round' && job.running ? (
        <JobProgress job={job} title="Musicky makes the first round" />
      ) : (
        <button className="go" disabled={job?.running} onClick={() => void attempt(() => api.startJob('round'))}>Make the first round</button>
      )}
    </div>
  );
}
