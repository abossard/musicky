import { goTo, useStore, type View } from './store';
import './NoMusic.css';
import { m } from './words';

/** What each step does with music. Collect has its own start. */
const PURPOSE: Record<Exclude<View, 'collect'>, () => string> = {
  explore: m.app_no_music_explore,
  check: m.app_no_music_check,
  build: m.app_no_music_build,
  export: m.app_no_music_export,
};

/** Each step without any track. It says what the step is for, and where to start. */
export function NoMusic({ step }: { step: Exclude<View, 'collect'> }) {
  const isAnalyzing = useStore((s) => s.job?.job === 'analyze' && s.job.running);
  return (
    <div className="view no-music">
      <h2>{isAnalyzing ? m.app_no_music_analyzing() : m.app_no_music_title()}</h2>
      <p>{PURPOSE[step]()} {isAnalyzing && m.app_no_music_first_tracks()}</p>
      <button className={isAnalyzing ? undefined : 'go'} onClick={() => goTo('collect')}>{isAnalyzing ? m.app_no_music_see_progress() : m.app_no_music_choose_folder()}</button>
    </div>
  );
}
