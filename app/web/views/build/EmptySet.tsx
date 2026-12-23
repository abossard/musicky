import { useEffect, useRef, type ReactNode } from 'react';
import { focusIsFree } from '../../focus';
import { goTo } from '../../store';
import { DraftForm } from './DraftForm';
import './EmptySet.css';

/** The start of a set. */
export function EmptySet({ notice }: { notice: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusIsFree()) box.current?.querySelector<HTMLElement>('.go')?.focus();
  }, []);
  return (
    <div className="view empty-set" ref={box}>
      <h2>Start your set</h2>
      {notice}
      <div className="empty-ways">
        <section>
          <h3>Let Musicky begin</h3>
          <p>Musicky picks songs that fit in key, tempo and sound. Drag the yellow line to say where the energy goes.</p>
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
