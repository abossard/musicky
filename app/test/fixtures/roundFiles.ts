import type { Label } from '../../core/types';
import { idOf, partsOf, rawFile, timeOf, type Made } from './analysisFiles';

/** An excerpt in bars. `clicks` moves the accent by this number of beats. */
interface Play {
  id: string;
  from: number;
  to: number;
  mark: number | null;
  clicks?: number;
}

/** A question about the first part with the label `on`. `bar` is its first bar. */
interface Question {
  on: Label;
  theory: string;
  question: 'yesno' | 'ab' | 'label' | 'locate';
  prompt: string;
  kind: string;
  plays: (bar: number) => Play[];
  claim?: object;
  more?: (bar: number, time: (bar: number) => number) => object;
}

const around = (bars: number) => (bar: number) => [{ id: 'main', from: Math.max(0, bar - bars), to: bar + bars, mark: bar }];
const withoutMark = (bars: number) => (bar: number) => around(bars)(bar).map((play) => ({ ...play, mark: null }));

/** Each kind of question, one time. The first ones have an answer. */
const QUESTIONS: Question[] = [
  { on: 'drop', theory: 'calibration', question: 'yesno', prompt: 'Does the drop start at the marker?', kind: 'drop', plays: around(4) },
  { on: 'breakdown', theory: 'calibration', question: 'yesno', prompt: 'Does the breakdown start at the marker?', kind: 'breakdown', plays: around(2) },
  { on: 'drop', theory: 'buildup', question: 'yesno', prompt: 'Is there a buildup before this drop?', kind: 'buildup_exists', plays: around(4), claim: { claimed: true }, more: () => ({ tap: false, none_label: 'No' }) },
  { on: 'breakdown', theory: 'labels', question: 'label', prompt: 'Is this part a breakdown?', kind: 'label', plays: around(4), claim: { label: 'breakdown' } },
  { on: 'drop', theory: 'lift', question: 'locate', prompt: 'Tap the bar where the drop starts', kind: 'drop', plays: withoutMark(4), more: (bar) => ({ alternatives: { ours: { bar }, lift: { bar: bar + 4 } } }) },
  { on: 'buildup', theory: 'calibration', question: 'locate', prompt: 'Tap the bar where the buildup starts', kind: 'buildup', plays: withoutMark(4), more: (bar) => ({ none_label: 'No buildup', before: bar + 4, alternatives: { ours: { bar } } }) },
  { on: 'intro', theory: 'calibration', question: 'label', prompt: 'Are the clicks on the beat, with the accent on bar 1?', kind: 'grid', plays: () => [{ id: 'main', from: 8, to: 12, mark: 8, clicks: 0 }] },
  {
    on: 'intro', theory: 'grid', question: 'ab', prompt: 'Which one has the accent on bar 1?', kind: 'grid',
    plays: () => [{ id: 'a', from: 8, to: 12, mark: 8, clicks: 0 }, { id: 'b', from: 8, to: 12, mark: 8, clicks: 2 }],
    more: () => ({ alternatives: { a: { source: 'ours', shift_beats: 0 }, b: { source: 'vdj', shift_beats: 2 } } }),
  },
  {
    on: 'drop', theory: 'drop', question: 'ab', prompt: 'Which marker is where the drop starts?', kind: 'drop',
    plays: (bar) => [{ id: 'a', from: bar - 4, to: bar, mark: bar - 2 }, { id: 'b', from: bar - 2, to: bar + 2, mark: bar }],
    more: (bar, time) => ({ alternatives: { a: { source: 'vdj', bar: bar - 2, time: time(bar - 2) }, b: { source: 'ours', bar, time: time(bar) } } }),
  },
  { on: 'breakdown', theory: 'intro', question: 'yesno', prompt: 'Does a new part start at the marker?', kind: 'missed', plays: around(2) },
];
const ANSWERS = ['yes', 'bar:9', 'no'];

const THEORIES = {
  calibration: 'The confidence numbers are honest',
  buildup: 'Every drop has a buildup',
  labels: 'Section labels are right',
  lift: 'Long drops start where we say',
  grid: 'Bar 1 is where we say',
  drop: 'Drops start where we say',
  intro: 'Long loud intros hide a new part',
};

function probe({ on, theory, question, prompt, kind, plays, claim, more }: Question, made: Made, n: number) {
  const part = partsOf(made.song).find((p) => p.label === on)!;
  const bar = part.start_bar;
  const time = (b: number) => timeOf(made.song, b);
  return {
    id: `r01-p${String(n + 1).padStart(3, '0')}`,
    track: idOf(made),
    title: rawFile(made).track.title,
    theory,
    question,
    prompt,
    claim: { kind, bar, ...(kind === 'label' && { end_bar: part.end_bar }), time: time(bar), confidence: 50, ...claim },
    plays: plays(bar).map(({ id, from, to, mark, clicks }) => ({ id, start: time(from), end: time(to), mark: mark == null ? null : time(mark), ...(clicks != null && { click_shift: clicks }) })),
    fresh: n % 2 === 0,
    bucket: n % 2 ? 'unsure' : 'random',
    ...more?.(bar, time),
  };
}

/** rounds/round-01.json, and rounds/answers.json with the answers to the first questions. */
export function roundFiles(all: Made[]) {
  const withAllParts = all.filter(({ song }) => ['buildup', 'drop', 'breakdown'].every((label) => song.parts.some(([l]) => l === label)));
  const probes = QUESTIONS.map((question, n) => probe(question, withAllParts[n], n));
  const answers = ANSWERS.map((answer, n) => [probes[n].id, { answer, at: `2026-12-02T18:0${n}:00`, round: 1, track: probes[n].track, claim: probes[n].claim }]);
  return {
    round: { round: 1, created: '2026-12-01T20:00:00', theories: Object.entries(THEORIES).map(([id, text]) => ({ id, text })), probes },
    answers: Object.fromEntries(answers) as Record<string, unknown>,
  };
}
