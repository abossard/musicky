import { useEffect, useRef, type ReactNode } from 'react';
import { focusIsFree } from '../../focus';
import { goTo } from '../../store';
import { DraftForm } from './DraftForm';
import './EmptySet.css';
import { m } from '../../words';

/** The start of a set. */
export function EmptySet({ notice }: { notice: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusIsFree()) box.current?.querySelector<HTMLElement>('.go')?.focus();
  }, []);
  return (
    <div className="view empty-set" ref={box}>
      <h2>{m.build_start_set()}</h2>
      {notice}
      <div className="empty-ways">
        <section>
          <h3>{m.build_draft_start()}</h3>
          <p>{m.build_draft_start_intro()}</p>
          <DraftForm />
        </section>
        <section>
          <h3>{m.build_select_yourself()}</h3>
          <p>{m.build_select_yourself_intro()}</p>
          <button onClick={() => goTo('explore')}>{m.build_select_in_explore()}</button>
        </section>
      </div>
    </div>
  );
}
