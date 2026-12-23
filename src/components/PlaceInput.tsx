import { useEffect, useId, useRef, useState } from 'react';
import type { PlaceRef } from '../types';

interface Suggestion {
  text: string;
  placeId: string;
}

async function fetchSuggestions(input: string, token: google.maps.places.AutocompleteSessionToken): Promise<Suggestion[]> {
  const places = google.maps.places as typeof google.maps.places & {
    AutocompleteSuggestion?: {
      fetchAutocompleteSuggestions(req: unknown): Promise<{
        suggestions: { placePrediction?: { text: { toString(): string }; placeId: string } | null }[];
      }>;
    };
  };
  try {
    if (places.AutocompleteSuggestion) {
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: token,
      });
      return suggestions.flatMap((s) =>
        s.placePrediction ? [{ text: s.placePrediction.text.toString(), placeId: s.placePrediction.placeId }] : [],
      );
    }
  } catch {
    // Places API (New) may not be enabled; fall back to the legacy service below
  }
  return new Promise((resolve) => {
    try {
      new google.maps.places.AutocompleteService().getPlacePredictions(
        { input, sessionToken: token },
        (preds) => resolve((preds ?? []).map((p) => ({ text: p.description, placeId: p.place_id }))),
      );
    } catch {
      resolve([]);
    }
  });
}

interface Props {
  label: string;
  value: string;
  onTextChange: (text: string) => void;
  onSelect: (place: PlaceRef) => void;
  onSave?: () => void;
  placeholder?: string;
  trailing?: React.ReactNode;
  mapsReady: boolean;
}

/** Accessible ARIA combobox backed by Google Places Autocomplete. */
export function PlaceInput({ label, value, onTextChange, onSelect, onSave, placeholder, trailing, mapsReady }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const skipNext = useRef(false);

  useEffect(() => {
    if (!mapsReady) return;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    window.clearTimeout(timer.current);
    if (value.trim().length < 3) {
      setItems([]);
      return;
    }
    timer.current = window.setTimeout(async () => {
      token.current ??= new google.maps.places.AutocompleteSessionToken();
      setItems(await fetchSuggestions(value, token.current));
      setActive(-1);
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [value, mapsReady]);

  function choose(s: Suggestion) {
    skipNext.current = true;
    token.current = null;
    setOpen(false);
    setItems([]);
    onTextChange(s.text);
    onSelect({ label: s.text, placeId: s.placeId });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' && items.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === 'ArrowUp' && items.length) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const expanded = open && items.length > 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <div className="combo">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            onChange={(e) => {
              onTextChange(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKeyDown}
          />
          {expanded && (
            <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="suggestions">
              {items.map((s, i) => (
                <li
                  key={s.placeId}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'active' : ''}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(s);
                  }}
                >
                  {s.text}
                </li>
              ))}
            </ul>
          )}
        </div>
        {trailing}
        {onSave && value.trim() && (
          <button type="button" className="icon-btn" onClick={onSave} aria-label={`Save ${label.toLowerCase()} place`} title="Save place">
            ★
          </button>
        )}
      </div>
    </div>
  );
}
