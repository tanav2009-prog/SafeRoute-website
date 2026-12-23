import type { SafetyResult } from '../types';

export function ScoreBreakdown({ safety, sourceName }: { safety: SafetyResult; sourceName: string }) {
  return (
    <details className="breakdown">
      <summary>Why {safety.total}/100? See the safety breakdown</summary>
      <ul>
        {safety.factors.map((f) => (
          <li key={f.key}>
            <div className="factor-head">
              <span>{f.label}</span>
              <span>
                {f.score}/100 × {Math.round(f.weight * 100)}% = {f.points.toFixed(1)} pts
              </span>
            </div>
            <div
              className="bar"
              role="progressbar"
              aria-label={`${f.label} score`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={f.score}
            >
              <span style={{ width: `${f.score}%` }} />
            </div>
            <p>{f.detail}</p>
          </li>
        ))}
      </ul>
      <p className="note">
        Incident data source: {sourceName}. The score is an estimate, not a guarantee of safety.
      </p>
    </details>
  );
}
