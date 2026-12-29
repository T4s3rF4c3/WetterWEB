import { useEffect, useState } from 'react';

/** Die vier Bereiche der Seite. Der Bereich steht in der Adresse (#radar), damit „Zurück" und Lesezeichen funktionieren. */
export const VIEWS = [
  { id: 'heute', label: 'Heute', icon: 'sun' },
  { id: 'radar', label: 'Radar', icon: 'radar' },
  { id: 'tage', label: 'Tage', icon: 'calendar' },
  { id: 'modelle', label: 'Modelle', icon: 'chart' },
] as const;

export type View = (typeof VIEWS)[number]['id'];

function readView(): View {
  const hash = window.location.hash.slice(1);
  return VIEWS.find((v) => v.id === hash)?.id ?? 'heute';
}

export function useView(): [View, () => void] {
  const [view, setView] = useState<View>(readView);
  useEffect(() => {
    const onHash = () => {
      setView(readView());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  /** Zurück auf „Heute", ohne einen Schritt im Verlauf anzulegen */
  const reset = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setView('heute');
  };
  return [view, reset];
}
