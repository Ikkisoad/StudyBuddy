import { useEffect, useState } from 'react';

export interface GeovannaPosition {
  x: number;
  y: number;
}

export interface GeovannaPreferences {
  corner: 'left' | 'right';
  hidden: boolean;
  awayMinutes: number;
  desktopReminders: boolean;
  position: GeovannaPosition | null;
  size: number;
}

const PREFERENCES_KEY = 'studybuddy.geovanna.preferences';
export const GEOVANNA_MIN_AWAY_MINUTES = 1;
export const GEOVANNA_MAX_AWAY_MINUTES = 240;
export const GEOVANNA_MIN_SIZE = 60;
export const GEOVANNA_MAX_SIZE = 500;
const DEFAULTS: GeovannaPreferences = {
  corner: 'right', hidden: false, awayMinutes: 5, desktopReminders: false, position: null, size: 100,
};

function isPositionFraction(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/** The nearest whole number of minutes Geovanna can wait. */
export function toAwayMinutes(minutes: number) {
  return Math.min(GEOVANNA_MAX_AWAY_MINUTES, Math.max(GEOVANNA_MIN_AWAY_MINUTES, Math.round(minutes)));
}

function readPreferences(): GeovannaPreferences {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) ?? 'null');
    if (saved) {
      const x = saved.position?.x;
      const y = saved.position?.y;
      return {
        corner: saved.corner === 'left' ? 'left' : 'right',
        hidden: saved.hidden === true,
        awayMinutes: Number.isInteger(saved.awayMinutes) && toAwayMinutes(saved.awayMinutes) === saved.awayMinutes
          ? saved.awayMinutes : DEFAULTS.awayMinutes,
        desktopReminders: saved.desktopReminders === true,
        position: isPositionFraction(x) && isPositionFraction(y) ? { x, y } : null,
        size: Number.isInteger(saved.size) && saved.size >= GEOVANNA_MIN_SIZE && saved.size <= GEOVANNA_MAX_SIZE
          ? saved.size : DEFAULTS.size,
      };
    }
  } catch {
    // Preferences can still be used until this tab closes.
  }
  return DEFAULTS;
}

export function useGeovannaPreferences() {
  const [preferences, setPreferences] = useState(readPreferences);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // Keep using the in-memory preferences.
    }
  }, [preferences]);

  const updatePreferences = (changes: Partial<GeovannaPreferences>) => {
    setPreferences((previous) => ({ ...previous, ...changes }));
  };

  return [preferences, updatePreferences] as const;
}
