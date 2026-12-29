import type { Place } from '../lib/types.ts';
import { Icon, Logo } from './Icons.tsx';
import { Search } from './Search.tsx';

interface Props {
  favs: Place[];
  notice: string | null;
  locating: boolean;
  onSelect: (p: Place) => void;
  onLocate: () => void;
}

/** Startansicht, solange noch kein Ort gewählt ist. */
export function Start({ favs, notice, locating, onSelect, onLocate }: Props) {
  // Auf Touch-Geräten würde der Fokus sofort die Bildschirmtastatur öffnen
  const focus = window.matchMedia('(hover: hover)').matches;
  return (
    <main className="start">
      <p className="start-brand">
        <Logo size={44} />
        WetterWEB
      </p>
      <h1>Für welchen Ort möchtest du das Wetter sehen?</h1>
      <Search onSelect={onSelect} autoFocus={focus} />
      <button type="button" className="start-locate" onClick={onLocate} disabled={locating}>
        <Icon name="locate" />
        {locating ? 'Standort wird bestimmt …' : 'Meinen Standort verwenden'}
      </button>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {favs.length > 0 && (
        <nav className="favs" aria-label="Favoriten">
          {favs.map((f) => (
            <button key={f.id} type="button" onClick={() => onSelect(f)}>
              {f.name}
            </button>
          ))}
        </nav>
      )}
    </main>
  );
}
