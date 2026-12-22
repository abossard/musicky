import type { Reason } from '../../../core/reasons';
import './Reasons.css';

/** Five small bars: key, tempo, sound, energy, voices. A low red one is the weak place. */
export function ReasonBars({ reasons }: { reasons: Reason[] }) {
  return (
    <span className="reason-bars" role="img" aria-label={reasons.map((r) => r.text).join(', ')} title={reasons.map((r) => r.text).join('\n')}>
      {reasons.map((r) => <i key={r.of} data-grade={r.grade} />)}
    </span>
  );
}

export const weakReasons = (reasons: Reason[]) => reasons.filter((r) => r.grade === 'weak').map((r) => r.text).join(', ');
