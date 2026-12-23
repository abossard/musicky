import { goTo, useStore, type View } from './store';
import './NoMusic.css';

/** What each step does with music. Collect has its own start. */
const PURPOSE: Record<Exclude<View, 'collect'>, string> = {
  explore: 'Here you find your tracks by their sound: similar tracks are near each other.',
  check: 'Here Musicky asks short questions about your tracks, and your answers make it better.',
  build: 'Here you link songs that go well together, and make a set.',
  export: 'Here your set goes into the MP3 files and into VirtualDJ.',
};

/** Each step without any track. It says what the step is for, and where to start. */
export function NoMusic({ step }: { step: Exclude<View, 'collect'> }) {
  const isListening = useStore((s) => s.job?.job === 'analyze' && s.job.running);
  return (
    <div className="view no-music">
      <h2>{isListening ? 'Musicky listens to your music' : 'There is no music here yet'}</h2>
      <p>{PURPOSE[step]} {isListening && 'The first tracks show here when they are ready.'}</p>
      <button className={isListening ? undefined : 'go'} onClick={() => goTo('collect')}>{isListening ? 'See the progress' : 'Choose a music folder'}</button>
    </div>
  );
}
