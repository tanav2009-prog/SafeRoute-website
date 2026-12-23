import { useEffect, useRef } from 'react';

interface Props {
  onAccept: () => void;
  onDecline: () => void;
}

export function ConsentDialog({ onAccept, onDecline }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDecline();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDecline]);

  return (
    <div className="modal-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="consent-title" aria-describedby="consent-desc" className="modal">
        <h2 id="consent-title">Allow location access?</h2>
        <div id="consent-desc">
          <p>SafeRoute uses your device location to place you on the map, follow your progress, detect when you leave the route, and update turn-by-turn directions.</p>
          <ul>
            <li>Your location stays in your browser. SafeRoute does not store it or send it to its own servers.</li>
            <li>Route requests send your current position to Google Maps to calculate directions, under Google's privacy policy.</li>
            <li>You can stop tracking at any time.</li>
          </ul>
          <p>Your browser will ask for permission next.</p>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onDecline}>
            Not now
          </button>
          <button type="button" className="btn primary" ref={ref} onClick={onAccept}>
            Allow location
          </button>
        </div>
      </div>
    </div>
  );
}
