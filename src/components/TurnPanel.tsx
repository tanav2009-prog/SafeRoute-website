import type { RouteStep } from '../types';
import { formatDistance } from '../lib/format';

interface Props {
  steps: RouteStep[];
  currentIndex: number;
  distanceToManeuverM: number | null;
  voiceSupported: boolean;
  voiceEnabled: boolean;
  onVoice: (on: boolean) => void;
}

export function TurnPanel({ steps, currentIndex, distanceToManeuverM, voiceSupported, voiceEnabled, onVoice }: Props) {
  const current = steps[currentIndex];
  const upcoming = steps.slice(currentIndex + 1, currentIndex + 4);
  if (!current) return null;

  return (
    <section className="turn-panel" aria-label="Turn-by-turn directions">
      <div className="current-step" role="status" aria-live="polite" aria-atomic="true">
        <span className="step-dist">
          {distanceToManeuverM !== null ? formatDistance(distanceToManeuverM) : formatDistance(current.distanceM)}
        </span>
        <span className="step-text">{current.instruction}</span>
      </div>
      {voiceSupported && (
        <label className="check">
          <input type="checkbox" checked={voiceEnabled} onChange={(e) => onVoice(e.target.checked)} />
          Voice guidance
        </label>
      )}
      {upcoming.length > 0 && (
        <ol className="upcoming" aria-label="Upcoming steps">
          {upcoming.map((s, i) => (
            <li key={currentIndex + i + 1}>
              {s.instruction} <span className="muted">({formatDistance(s.distanceM)})</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
