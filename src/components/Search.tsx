import { useEffect, useId, useRef, useState } from 'react';
import { searchPlaces } from '../lib/api.ts';
import type { Place } from '../lib/types.ts';
import { Icon } from './Icons.tsx';

export function Search({ onSelect, autoFocus }: { onSelect: (p: Place) => void; autoFocus?: boolean }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'empty' | 'error'>('idle');
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setState('idle');
      return;
    }
    let alive = true;
    setState('loading');
    const timer = setTimeout(() => {
      searchPlaces(q)
        .then((r) => {
          if (!alive) return;
          setResults(r);
          setActive(0);
          setState(r.length ? 'idle' : 'empty');
        })
        .catch(() => {
          if (!alive) return;
          setResults([]);
          setState('error');
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const choose = (p: Place) => {
    onSelect(p);
    setQuery('');
    setOpen(false);
  };

  const showList = open && query.trim().length >= 2;

  return (
    <div className="search" ref={box}>
      <span className="search-icon">
        <Icon name="search" />
      </span>
      <input
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Ort suchen"
        placeholder="Ort oder Postleitzahl suchen"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          // Beim Laden stehen noch Treffer der vorigen Eingabe in der Liste
          } else if (e.key === 'Enter' && state !== 'loading' && results[active]) {
            e.preventDefault();
            choose(results[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul className="search-list" id={listId} role="listbox">
          {results.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : undefined}
              onPointerEnter={() => setActive(i)}
              onClick={() => choose(p)}
            >
              <strong>{p.name}</strong>
              <span>{[p.region, p.country].filter(Boolean).join(', ')}</span>
            </li>
          ))}
          {state === 'loading' && !results.length && <li className="search-note">Suche …</li>}
          {state === 'empty' && <li className="search-note">Kein Ort gefunden. Schreibweise prüfen.</li>}
          {state === 'error' && <li className="search-note">Ortssuche gerade nicht erreichbar.</li>}
        </ul>
      )}
    </div>
  );
}
