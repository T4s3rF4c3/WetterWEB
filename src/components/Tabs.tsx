import type { CSSProperties } from 'react';
import { VIEWS } from '../lib/view.ts';
import type { View } from '../lib/view.ts';
import { Icon } from './Icons.tsx';

export function Tabs({ view }: { view: View }) {
  const index = VIEWS.findIndex((v) => v.id === view);
  return (
    <nav className="tabs glass" aria-label="Bereiche" style={{ '--tab': index } as CSSProperties}>
      {VIEWS.map((v) => (
        <a key={v.id} href={`#${v.id}`} aria-current={v.id === view ? 'page' : undefined}>
          <Icon name={v.icon} />
          {v.label}
        </a>
      ))}
    </nav>
  );
}
