export interface UiPreferences {
  reducedMotion: boolean;
  highContrast: boolean;
}

export const UI_PREFERENCE_KEYS = {
  reducedMotion: "hl_reduce_motion",
  highContrast: "hl_high_contrast",
} as const;

const BODY_CLASS_MAP = {
  reducedMotion: "ui-reduced-motion",
  highContrast: "ui-high-contrast",
} as const;

function readBooleanPreference(storageKey: string) {
  if (typeof window === "undefined") {
    return false;
  }

  return window.localStorage.getItem(storageKey) === "true";
}

export function readUiPreferences(): UiPreferences {
  return {
    reducedMotion: readBooleanPreference(UI_PREFERENCE_KEYS.reducedMotion),
    highContrast: readBooleanPreference(UI_PREFERENCE_KEYS.highContrast),
  };
}

export function applyUiPreferencesToDocument(preferences: UiPreferences) {
  if (typeof document === "undefined") {
    return;
  }

  document.body.classList.toggle(BODY_CLASS_MAP.reducedMotion, preferences.reducedMotion);
  document.body.classList.toggle(BODY_CLASS_MAP.highContrast, preferences.highContrast);
}

export function saveUiPreference<K extends keyof UiPreferences>(
  key: K,
  value: UiPreferences[K]
): UiPreferences {
  if (typeof window !== "undefined") {
    const storageKey =
      key === "reducedMotion" ? UI_PREFERENCE_KEYS.reducedMotion : UI_PREFERENCE_KEYS.highContrast;
    window.localStorage.setItem(storageKey, String(value));
  }

  const nextPreferences = {
    ...readUiPreferences(),
    [key]: value,
  };

  applyUiPreferencesToDocument(nextPreferences);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("hl-ui-preferences-changed", {
        detail: nextPreferences,
      })
    );
  }

  return nextPreferences;
}
