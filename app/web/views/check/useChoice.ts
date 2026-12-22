import { useState } from 'react';

/** A choice that this browser keeps, such as "Click on each beat". */
export function useChoice(name: string, start: boolean): [boolean, (on: boolean) => void] {
  const key = `musicky.check.${name}`;
  const [on, setOn] = useState(() => (localStorage.getItem(key) ?? String(start)) === 'true');
  return [
    on,
    (next) => {
      localStorage.setItem(key, String(next));
      setOn(next);
    },
  ];
}
