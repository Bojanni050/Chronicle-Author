import type {
  AiProviderConfigError,
  AiProviderId,
  AiProviderSettings,
  RemoteAiProviderId,
} from '../../types/assistant';

export const AI_PROVIDER_SETTINGS_KEY = 'chronicle_ai_provider_settings_v1';
export const AI_PROVIDER_SETTINGS_EVENT = 'chronicle-ai-provider-settings-changed';

const REMOTE_PROVIDERS: RemoteAiProviderId[] = ['google', 'openrouter', 'custom'];
const PROVIDER_IDS: AiProviderId[] = ['local', ...REMOTE_PROVIDERS];

export const DEFAULT_AI_PROVIDER_SETTINGS: AiProviderSettings = {
  version: 1,
  provider: 'local',
  models: { google: '', openrouter: '', custom: '' },
  apiKeys: { google: '', openrouter: '', custom: '' },
  customEndpoint: '',
  cloudOptIns: { google: false, openrouter: false, custom: false },
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeAiProviderSettings(
  settings: Partial<AiProviderSettings>
): AiProviderSettings {
  const provider = PROVIDER_IDS.includes(settings.provider as AiProviderId)
    ? settings.provider as AiProviderId
    : 'local';
  return {
    version: 1,
    provider,
    models: {
      google: text(settings.models?.google),
      openrouter: text(settings.models?.openrouter),
      custom: text(settings.models?.custom),
    },
    apiKeys: {
      google: text(settings.apiKeys?.google),
      openrouter: text(settings.apiKeys?.openrouter),
      custom: text(settings.apiKeys?.custom),
    },
    customEndpoint: text(settings.customEndpoint),
    cloudOptIns: {
      google: settings.cloudOptIns?.google === true,
      openrouter: settings.cloudOptIns?.openrouter === true,
      custom: settings.cloudOptIns?.custom === true,
    },
  };
}

function emitChange(settings: AiProviderSettings): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(AI_PROVIDER_SETTINGS_EVENT, { detail: settings }));
}

export function loadAiProviderSettings(): AiProviderSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return normalizeAiProviderSettings(DEFAULT_AI_PROVIDER_SETTINGS);
  }
  try {
    const raw = window.localStorage.getItem(AI_PROVIDER_SETTINGS_KEY);
    if (!raw) return normalizeAiProviderSettings(DEFAULT_AI_PROVIDER_SETTINGS);
    return normalizeAiProviderSettings(JSON.parse(raw) as Partial<AiProviderSettings>);
  } catch {
    return normalizeAiProviderSettings(DEFAULT_AI_PROVIDER_SETTINGS);
  }
}

/** Saves configuration only. This function never contacts a provider. */
export function saveAiProviderSettings(settings: AiProviderSettings): AiProviderSettings {
  const normalized = normalizeAiProviderSettings(settings);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(AI_PROVIDER_SETTINGS_KEY, JSON.stringify(normalized));
    emitChange(normalized);
  }
  return normalized;
}

export function resetAiProviderSettings(): AiProviderSettings {
  const cleared = normalizeAiProviderSettings(DEFAULT_AI_PROVIDER_SETTINGS);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(AI_PROVIDER_SETTINGS_KEY);
    emitChange(cleared);
  }
  return cleared;
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'localhost'
    || normalized === '127.0.0.1'
    || normalized === '::1'
    || normalized === '[::1]';
}

export function getAiProviderConfigError(
  settings: AiProviderSettings
): AiProviderConfigError | null {
  if (settings.provider === 'local') return null;
  const provider = settings.provider;
  if (!settings.models[provider]?.trim()) return 'missing-model';
  if (provider !== 'custom' && !settings.apiKeys[provider]?.trim()) return 'missing-api-key';
  if (provider !== 'custom') return null;

  const endpoint = settings.customEndpoint.trim();
  if (!endpoint) return 'missing-endpoint';
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return 'invalid-endpoint';
  }
  if (url.username || url.password) return 'invalid-endpoint';
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'invalid-endpoint';
  if (url.protocol === 'http:' && !isLoopbackHostname(url.hostname)) {
    return 'insecure-endpoint';
  }
  return null;
}
