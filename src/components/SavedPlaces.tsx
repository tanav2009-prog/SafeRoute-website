import type { PlaceRef } from '../types';

interface Props {
  places: PlaceRef[];
  onUse: (place: PlaceRef, as: 'origin' | 'destination') => void;
  onRemove: (place: PlaceRef) => void;
}

export function SavedPlaces({ places, onUse, onRemove }: Props) {
  return (
    <details className="saved">
      <summary>Saved places ({places.length})</summary>
      {places.length === 0 ? (
        <p className="muted">Tap ★ next to a place to save it. Saved places stay in this browser only.</p>
      ) : (
        <ul>
          {places.map((p) => (
            <li key={p.label}>
              <span className="saved-label">{p.label}</span>
              <span className="saved-actions">
                <button type="button" className="link-btn" onClick={() => onUse(p, 'origin')}>
                  From
                </button>
                <button type="button" className="link-btn" onClick={() => onUse(p, 'destination')}>
                  To
                </button>
                <button type="button" className="link-btn danger" onClick={() => onRemove(p)} aria-label={`Remove ${p.label}`}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
