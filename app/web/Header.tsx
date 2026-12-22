import { IconArrowBackUp, IconArrowForwardUp, IconHelp } from '@tabler/icons-react';
import { useEffect } from 'react';
import './Header.css';
import { JobSign } from './header/JobSign';
import { SessionMenu } from './header/SessionMenu';
import { SnapshotMenu } from './header/SnapshotMenu';
import { openHelp } from './Help';
import { Stages } from './Stages';
import { getState, notify, redo, undo, useStore } from './store';

const ICON = { size: 18, stroke: 1.75 };

export function Header() {
  return (
    <header className="top">
      <h1 className="mark">Musicky</h1>
      <SessionMenu />
      <SnapshotMenu />
      <Stages />
      <div className="top-end">
        <JobSign />
        <History />
        <button className="quiet icon" aria-label="Help and keys" title="Help and keys" onClick={openHelp}>
          <IconHelp {...ICON} />
        </button>
      </div>
    </header>
  );
}

/** The change can be in a view that is not open, so a message names it. */
async function goBack() {
  const before = getState().session.step;
  await undo();
  const { step, redo: done } = getState().session;
  if (step !== before) notify(`Undone: ${done}`);
}

async function goForward() {
  const before = getState().session.step;
  await redo();
  const { step, undo: done } = getState().session;
  if (step !== before) notify(`Redone: ${done}`);
}

const TEXT_FIELDS = 'textarea, [contenteditable], input:not([type=checkbox], [type=radio], [type=range])';

function onKey(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
  if ((event.target as Element).closest?.(TEXT_FIELDS) || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  void (event.shiftKey ? goForward() : goBack());
}

function History() {
  const undoName = useStore((s) => s.session.undo);
  const redoName = useStore((s) => s.session.redo);
  useEffect(() => {
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const undoText = undoName ? `Undo: ${undoName}` : 'Nothing to undo';
  const redoText = redoName ? `Redo: ${redoName}` : 'Nothing to redo';
  return (
    <div className="segments" role="group" aria-label="History">
      <button className="icon" disabled={!undoName} aria-label={undoText} title={undoText} onClick={goBack}>
        <IconArrowBackUp {...ICON} />
      </button>
      <button className="icon" disabled={!redoName} aria-label={redoText} title={redoText} onClick={goForward}>
        <IconArrowForwardUp {...ICON} />
      </button>
    </div>
  );
}
