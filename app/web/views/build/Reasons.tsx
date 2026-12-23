import type { Reason } from '../../../core/reasons';
import './Reasons.css';
import { listOf, textOf } from '../../words';

/** Five small bars: key, tempo, sound, energy, voices. A low red one is the weak place. */
export function ReasonBars({ reasons }: { reasons: Reason[] }) {
  return (
    <span className="reason-bars" role="img" aria-label={reasonList(reasons)} title={reasons.map((r) => textOf(r.text)).join('\n')}>
      {reasons.map((r) => <i key={r.of} data-grade={r.grade} />)}
    </span>
  );
}

export const reasonList = (reasons: Reason[]) => listOf(reasons.map((r) => textOf(r.text)));

export const weakReasons = (reasons: Reason[]) => reasonList(reasons.filter((r) => r.grade === 'weak'));
