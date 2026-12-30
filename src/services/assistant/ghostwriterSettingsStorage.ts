import type { GhostwriterSettings } from '../../types/assistant';

export const GHOSTWRITER_SETTINGS_KEY = 'chronicle_ghostwriter_settings_v1';

export const DEFAULT_GHOSTWRITER_SETTINGS: GhostwriterSettings = {
  version: 1,
  enabled: false,
  modelOptIn: false,
};

export function loadGhostwriterSettings(): GhostwriterSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_GHOSTWRITER_SETTINGS };
  }

  try {
    const raw = window.localStorage.getItem(GHOSTWRITER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_GHOSTWRITER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GhostwriterSettings>;
    return {
      version: 1,
      enabled: parsed.enabled === true,
      modelOptIn: parsed.modelOptIn === true,
    };
  } catch {
    return { ...DEFAULT_GHOSTWRITER_SETTINGS };
  }
}

export function saveGhostwriterSettings(settings: GhostwriterSettings): GhostwriterSettings {
  const normalized: GhostwriterSettings = {
    version: 1,
    enabled: settings.enabled === true,
    modelOptIn: settings.modelOptIn === true,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(GHOSTWRITER_SETTINGS_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

export function resetGhostwriterSettings(): GhostwriterSettings {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(GHOSTWRITER_SETTINGS_KEY);
  }
  return { ...DEFAULT_GHOSTWRITER_SETTINGS };
}
