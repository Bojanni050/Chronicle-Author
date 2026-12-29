import type { AssistantSettings } from '../../types/assistant';

export const DEFAULT_LOCAL_MODEL_ID = 'Xenova/multilingual-e5-small';
export const ASSISTANT_SETTINGS_KEY = 'chronicle_assistant_settings_v1';

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  version: 1,
  enabled: false,
  semanticOptIn: false,
  localModelId: DEFAULT_LOCAL_MODEL_ID,
};

export function loadAssistantSettings(): AssistantSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_ASSISTANT_SETTINGS };
  }

  try {
    const raw = window.localStorage.getItem(ASSISTANT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ASSISTANT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      version: 1,
      enabled: parsed.enabled === true,
      semanticOptIn: parsed.semanticOptIn === true,
      localModelId: typeof parsed.localModelId === 'string' && parsed.localModelId.trim()
        ? parsed.localModelId
        : DEFAULT_LOCAL_MODEL_ID,
    };
  } catch {
    return { ...DEFAULT_ASSISTANT_SETTINGS };
  }
}

export function saveAssistantSettings(settings: AssistantSettings): AssistantSettings {
  const normalized: AssistantSettings = {
    version: 1,
    enabled: settings.enabled,
    semanticOptIn: settings.semanticOptIn,
    localModelId: settings.localModelId || DEFAULT_LOCAL_MODEL_ID,
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(ASSISTANT_SETTINGS_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

export function resetAssistantSettings(): AssistantSettings {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(ASSISTANT_SETTINGS_KEY);
  }
  return { ...DEFAULT_ASSISTANT_SETTINGS };
}
