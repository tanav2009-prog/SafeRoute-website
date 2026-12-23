import type { ScoredRoute, Strategy } from '../types';
import { STRATEGY_LABELS } from '../lib/routes';
import { formatClock, formatDistance, formatDuration } from '../lib/format';

interface Props {
  strategy: Strategy;
  onStrategy: (s: Strategy) => void;
  /** Index of the route chosen by each strategy. */
  picks: Record<Strategy, number>;
  routes: ScoredRoute[];
  selectedIndex: number;
  onSelectRoute: (index: number) => void;
}

const STRATEGIES: Strategy[] = ['fastest', 'safest', 'balanced'];

export function RouteTabs({ strategy, onStrategy, picks, routes, selectedIndex, onSelectRoute }: Props) {
  return (
    <section aria-label="Route options">
      <div role="tablist" aria-label="Route preference" className="tabs">
        {STRATEGIES.map((s) => {
          const r = routes[picks[s]];
          return (
            <button
              key={s}
              role="tab"
              id={`tab-${s}`}
              aria-selected={strategy === s}
              aria-controls="route-panel"
              tabIndex={strategy === s ? 0 : -1}
              className={strategy === s ? 'tab active' : 'tab'}
              onClick={() => onStrategy(s)}
              onKeyDown={(e) => {
                const i = STRATEGIES.indexOf(s);
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  const next = STRATEGIES[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3];
                  onStrategy(next);
                  document.getElementById(`tab-${next}`)?.focus();
                }
              }}
            >
              <span className="tab-name">{STRATEGY_LABELS[s]}</span>
              {r && (
                <span className="tab-meta">
                  {formatDuration(r.durationS)} · {r.safety.total}/100
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div id="route-panel" role="tabpanel" aria-labelledby={`tab-${strategy}`}>
        <ul className="route-list" aria-label="Available routes">
          {routes.map((r, i) => (
            <li key={r.id}>
              <button
                type="button"
                className={i === selectedIndex ? 'route-card selected' : 'route-card'}
                aria-pressed={i === selectedIndex}
                onClick={() => onSelectRoute(i)}
              >
                <span className="route-title">
                  via {r.summary}
                  {i === picks.fastest && <span className="badge">Fastest</span>}
                  {i === picks.safest && <span className="badge safe">Safest</span>}
                </span>
                <span className="route-stats">
                  <strong>{formatDuration(r.durationS)}</strong>
                  <span>{formatDistance(r.distanceM)}</span>
                  <span>Arrive {formatClock(new Date(Date.now() + r.durationS * 1000))}</span>
                </span>
                <span className={`score score-${r.safety.label === 'Safer' ? 'good' : r.safety.label === 'Moderate' ? 'mid' : 'low'}`}>
                  Safety {r.safety.total}/100 · {r.safety.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
