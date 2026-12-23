import { IconArrowsShuffle, IconRoute, IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { clock } from '../../../../core/bars';
import type { Graph } from '../../../../core/graph';
import { lengthOf, timesOf } from '../../../../core/route';
import type { Track, TrackId } from '../../../../core/types';
import { openSteps } from '../steps';
import { shape } from '../look';
import { LengthSlider } from './LengthSlider';
import { usePlan, type Planning } from './planning';
import './RoutePanel.css';
import { m } from '../../../words';

interface RoutePanelProps {
  planning: Planning;
  byId: ReadonlyMap<TrackId, Track>;
  graph: Graph;
  /** The present route. */
  route: TrackId[];
  /** The energy line, where the person can drag it. */
  children: ReactNode;
}

/** The wish of the person: how long, and how much energy. The route follows each change, and each one is a step with undo. */
export function RoutePanel({ planning, byId, graph, route, children }: RoutePanelProps) {
  const planned = usePlan(planning).route ?? route;
  const length = lengthOf(timesOf(planned.flatMap((id) => byId.get(id) ?? []), graph));
  const open = openSteps({ set: planned.map((id) => ({ id, phase: '' })) }, graph).length;
  return (
    <aside className="route-panel" aria-labelledby="route-title">
      <div className="ways-head">
        <h3 id="route-title">{m.build_length_energy()}</h3>
        <button className="quiet icon" onClick={() => shape(false)} aria-label={m.build_close_planning()} title={m.deck_close_key()}><IconX size={18} stroke={1.75} /></button>
      </div>
      <LengthSlider planning={planning} />
      {children}
      <p className="dim">{m.build_planning_help()}</p>
      <dl className="route-facts">
        <div><dt>{m.explore_tracks()}</dt><dd>{planned.length}</dd></div>
        <div><dt>{m.build_length()}</dt><dd>{clock(length)}</dd></div>
        <div><dt>{m.build_without_link()}</dt><dd>{open}</dd></div>
      </dl>
      <div className="row">
        <button className="go" onClick={() => planning.shape({}, true)}><IconRoute size={18} stroke={1.75} />{m.build_plan_set()}</button>
        <button onClick={() => planning.another(planned)}><IconArrowsShuffle size={18} stroke={1.75} />{m.build_another_version()}</button>
      </div>
    </aside>
  );
}
