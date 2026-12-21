import { useEffect, useState } from 'react';

export interface GeovannaPreferences {
  corner: 'left' | 'right';
  hidden: boolean;
  awayMinutes: number;
  desktopReminders: boolean;
}

const PREFERENCES_KEY = 'studybuddy.geovanna.preferences';
export const GEOVANNA_AWAY_OPTIONS = [1, 3, 5, 10, 15, 30];
const DEFAULTS: GeovannaPreferences = { corner: 'right', hidden: false, awayMinutes: 5, desktopReminders: false };

function readPreferences(): GeovannaPreferences {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) ?? 'null');
    if (saved) {
      return {
        corner: saved.corner === 'left' ? 'left' : 'right',
        hidden: saved.hidden === true,
        awayMinutes: GEOVANNA_AWAY_OPTIONS.includes(saved.awayMinutes) ? saved.awayMinutes : DEFAULTS.awayMinutes,
        desktopReminders: saved.desktopReminders === true,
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
