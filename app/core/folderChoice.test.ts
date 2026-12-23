import { expect, test } from 'vitest';
import { choose, chosenBy, markOf, NO_FOLDERS, takenOut } from './folderChoice';

/** Each step takes a folder in (+) or out (-). */
const after = (...steps: string[]) => steps.reduce((choice, step) => choose(choice, step.slice(1), step[0] === '+'), NO_FOLDERS);

test.each([
  { steps: [], marks: { '/m': 'out', '/m/may': 'out' } },
  { steps: ['+/m/may'], marks: { '/m': 'partly', '/m/may': 'chosen', '/m/may/club': 'chosen', '/m/maybe': 'out', '/m/june': 'out', '/': 'partly' } },
  { steps: ['+/m', '-/m/may'], marks: { '/m': 'partly', '/m/may': 'out', '/m/may/club': 'out', '/m/june': 'chosen' } },
  { steps: ['+/m', '-/m/may', '+/m/may/club'], marks: { '/m': 'partly', '/m/may': 'partly', '/m/may/club': 'chosen', '/m/may/old': 'out' } },
  { steps: ['+/m', '-/m/may', '+/m/may'], marks: { '/m': 'chosen', '/m/may': 'chosen' } },
  { steps: ['+/m/may', '+/m/june', '+/m'], marks: { '/m': 'chosen', '/m/may': 'chosen' } },
  { steps: ['+/m', '-/m/may', '-/m'], marks: { '/m': 'out', '/m/may': 'out', '/m/june': 'out' } },
  { steps: ['+/', '-/m'], marks: { '/': 'partly', '/m': 'out', '/a': 'chosen' } },
])('the marks after $steps', ({ steps, marks }) => {
  const choice = after(...steps);
  expect(Object.fromEntries(Object.keys(marks).map((path) => [path, markOf(choice, path)]))).toEqual(marks);
});

test('the choice stays as short as what the person did, and each folder knows who brought it in', () => {
  expect(after('+/m/may', '+/m/june', '+/m')).toEqual({ folders: ['/m'], without: [] });
  const choice = after('+/m', '-/m/may', '+/m/may/club', '-/m/may/club/old', '+/n');
  expect(choice).toEqual({ folders: ['/m', '/m/may/club', '/n'], without: ['/m/may', '/m/may/club/old'] });
  expect(['/m/june', '/m/may/x', '/m/may/club/new', '/n/a'].map((path) => chosenBy(choice, path))).toEqual(['/m', null, '/m/may/club', '/n']);
  expect(choice.folders.map((folder) => takenOut(choice, folder))).toEqual([['/m/may'], ['/m/may/club/old'], []]);
});
