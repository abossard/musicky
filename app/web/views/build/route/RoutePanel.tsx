import { IconArrowsShuffle, IconHeadphones, IconRoute, IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { clock } from '../../../../core/bars';
import type { Graph } from '../../../../core/graph';
import { lengthOf, timesOf } from '../../../../core/route';
import { count } from '../../../../core/session';
import type { Track, TrackId } from '../../../../core/types';
import { openSteps } from '../steps';
import { shape, startTour } from '../work';
import { LengthSlider } from './LengthSlider';
import { usePlan, type Planning } from './planning';
import './RoutePanel.css';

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
        <h3 id="route-title">Find a route</h3>
        <button className="quiet icon" onClick={() => shape(false)} aria-label="Close the route" title="Close (Esc)"><IconX size={18} stroke={1.75} /></button>
      </div>
      <LengthSlider planning={planning} />
      {children}
      <p className="dim">Drag the points of the yellow line. The route follows. It uses your links first, and the phases stay in their order.</p>
      <dl className="route-facts">
        <div><dt>Songs</dt><dd>{planned.length}</dd></div>
        <div><dt>Length</dt><dd>{clock(length)}</dd></div>
        <div><dt>Without a link</dt><dd>{open}</dd></div>
      </dl>
      <div className="row">
        <button className="go" onClick={() => planning.shape({}, true)}><IconRoute size={18} stroke={1.75} />Find a route</button>
        <button onClick={() => planning.another(planned)}><IconArrowsShuffle size={18} stroke={1.75} />Another one</button>
      </div>
      {open > 0 && <button className="route-tour" onClick={startTour}><IconHeadphones size={18} stroke={1.75} />{count(open, 'change')} to hear</button>}
    </aside>
  );
}
