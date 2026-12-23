import { useMemo } from 'react';
import type { Stop } from '../../../core/route';
import { useStore } from '../../store';
import { parts } from './order';
import { Evening } from './route/Evening';
import type { Planning } from './route/planning';
import { SetList, type Naming } from './SetList';
import { useSetEditor } from './useSetEditor';
import { m } from '../../words';

interface ListViewProps {
  stops: Stop[];
  planning: Planning | null;
  naming: Naming;
  setNaming: (naming: Naming) => void;
}

/** The set as a list: the evening as a picture, then the phases with their songs. */
export function ListView({ stops, planning, naming, setNaming }: ListViewProps) {
  const editor = useSetEditor();
  const state = useStore((s) => s.session.state);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const shown = useMemo(() => parts(state, byId, stops), [state, byId, stops]);
  return (
    <section className="build-list" aria-label={m.build_set()}>
      <Evening
        state={state}
        byId={byId}
        graph={graph}
        focus={editor.choice.cursor}
        planning={planning}
        onSong={(id) => {
          editor.show(id);
          editor.sound.playOrStop(id);
        }}
        onPhase={(phase) => editor.reach(`[data-head="${CSS.escape(phase)}"]`, false, 'start')}
      />
      <div className="build-rows scroll">
        <SetList editor={editor} parts={shown} naming={naming} setNaming={setNaming} />
      </div>
    </section>
  );
}
