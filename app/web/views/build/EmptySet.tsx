import { useEffect, useRef } from 'react';
import { goTo, useStore } from '../../store';
import { DraftForm } from './DraftForm';
import './EmptySet.css';

/** The start of a set. `takeFocus` when the last track just left the set. */
export function EmptySet({ takeFocus }: { takeFocus: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const noTracks = useStore((s) => !s.tracks.length);
  useEffect(() => {
    if (takeFocus) box.current?.querySelector<HTMLElement>('.go')?.focus();
  }, [takeFocus]);
  if (noTracks) {
    return (
      <div className="view empty-set">
        <h2>There are no tracks yet</h2>
        <p>Choose a music folder in Collect. Then build your set here.</p>
        <button className="go" onClick={() => goTo('collect')}>Go to Collect</button>
      </div>
    );
  }
  return (
    <div className="view empty-set" ref={box}>
      <h2>Start your set</h2>
      <div className="empty-ways">
        <section>
          <h3>Let Musicky begin</h3>
          <p>Musicky picks tracks that fit in key, tempo, and sound. The energy rises to a peak and lands softly. Then you change what you want.</p>
          <DraftForm />
        </section>
        <section>
          <h3>Choose the tracks yourself</h3>
          <p>Listen to your tracks on the sound map, and add the ones that you like. They appear here in play order.</p>
          <button onClick={() => goTo('explore')}>Choose tracks in Explore</button>
        </section>
      </div>
    </div>
  );
}
