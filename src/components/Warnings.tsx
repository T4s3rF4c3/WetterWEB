import { dayTime } from '../lib/format.ts';
import type { BsAlert, BsAlerts } from '../lib/types.ts';
import { Icon } from './Icons.tsx';

const LEVEL: Record<string, { n: number; label: string }> = {
  minor: { n: 1, label: 'Wetterwarnung' },
  moderate: { n: 2, label: 'Markantes Wetter' },
  severe: { n: 3, label: 'Unwetterwarnung' },
  extreme: { n: 4, label: 'Extremes Unwetter' },
};

const level = (a: BsAlert) => LEVEL[a.severity ?? 'minor'] ?? LEVEL.minor;

export function Warnings({ alerts, available }: { alerts: BsAlerts | null; available: boolean }) {
  const list = [...(alerts?.alerts ?? [])].sort((a, b) => level(b).n - level(a).n);
  const area = alerts?.location?.district ?? alerts?.location?.name;

  return (
    <section className="card" aria-labelledby="warn-h">
      <h2 id="warn-h" className="card-title">
        Amtliche Warnungen
      </h2>
      {!available ? (
        <p className="muted">Warnungen des DWD gibt es nur für Orte in Deutschland.</p>
      ) : list.length === 0 ? (
        <p className="all-clear">
          <Icon name="check" />
          Keine Warnungen{area ? ` für ${area}` : ''}
        </p>
      ) : (
        <ul className="warn-list">
          {list.map((a) => {
            const l = level(a);
            const preliminary = a.urgency === 'future';
            return (
              <li key={a.id} className={`warn warn-${l.n}`}>
                <details>
                  <summary>
                    <span className="warn-badge">
                      <Icon name="alert" size={14} />
                      {preliminary ? 'Vorabinformation' : `Stufe ${l.n} · ${l.label}`}
                    </span>
                    <strong>{a.event_de ?? a.headline_de ?? 'Warnung'}</strong>
                    <span className="muted">
                      {a.onset && dayTime(Date.parse(a.onset))}
                      {a.expires && ` bis ${dayTime(Date.parse(a.expires))}`}
                    </span>
                  </summary>
                  {a.description_de && <p>{a.description_de}</p>}
                  {a.instruction_de && <p className="muted">{a.instruction_de}</p>}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
