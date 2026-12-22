import { useId, useState } from 'react';

interface NameFormProps {
  label: string;
  /** The name in the field at the start. It is selected, so typing replaces it. */
  start: string;
  save: string;
  onSave: (name: string) => Promise<unknown>;
}

export function NameForm({ label, start, save, onSave }: NameFormProps) {
  const id = useId();
  const [name, setName] = useState(start);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="stack name-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        void onSave(name.trim()).finally(() => setBusy(false));
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="name-row">
        <input id={id} type="text" value={name} maxLength={200} autoFocus autoComplete="off" onFocus={(event) => event.target.select()} onChange={(event) => setName(event.target.value)} />
        <button className="go" disabled={busy || !name.trim()}>{save}</button>
      </div>
    </form>
  );
}
