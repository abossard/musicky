import { IconArrowBackUp, IconArrowForwardUp, IconHelp } from '@tabler/icons-react';
import { useEffect } from 'react';
import { isInText } from './focus';
import './Header.css';
import { SessionMenu } from './header/SessionMenu';
import { SnapshotMenu } from './header/SnapshotMenu';
import { openHelp } from './Help';
import { Stages } from './Stages';
import { redo, undo, useStore } from './store';
import { language, languages, m, setLanguage, textOf } from './words';

const ICON = { size: 18, stroke: 1.75 };
const NAME = 'Musicky';

export function Header() {
  return (
    <header className="top">
      <div className="top-start">
        <h1 className="mark">{NAME}</h1>
        <SessionMenu />
        <SnapshotMenu />
      </div>
      <Stages />
      <div className="top-end">
        <History />
        {languages.length > 1 && <Language />}
        <button className="quiet icon" aria-label={m.app_help()} title={m.app_help()} onClick={openHelp}>
          <IconHelp {...ICON} />
        </button>
      </div>
    </header>
  );
}

/** Each language has its own name. A new one loads the page again. */
function Language() {
  return (
    <select aria-label={m.app_language()} value={language()} onChange={(event) => void setLanguage(event.target.value as ReturnType<typeof language>)}>
      {languages.map((code) => <option key={code} value={code}>{new Intl.DisplayNames(code, { type: 'language' }).of(code)}</option>)}
    </select>
  );
}

function onKey(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
  if (isInText(event.target) || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  void (event.shiftKey ? redo() : undo());
}

function History() {
  const undoName = useStore((s) => s.session.undo);
  const redoName = useStore((s) => s.session.redo);
  useEffect(() => {
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const undoText = undoName ? m.app_undo({ name: textOf(undoName) }) : m.app_nothing_undo();
  const redoText = redoName ? m.app_redo({ name: textOf(redoName) }) : m.app_nothing_redo();
  return (
    <div className="segments" role="group" aria-label={m.app_history()}>
      <button className="icon" disabled={!undoName} aria-label={undoText} title={undoText} onClick={undo}>
        <IconArrowBackUp {...ICON} />
      </button>
      <button className="icon" disabled={!redoName} aria-label={redoText} title={redoText} onClick={redo}>
        <IconArrowForwardUp {...ICON} />
      </button>
    </div>
  );
}
