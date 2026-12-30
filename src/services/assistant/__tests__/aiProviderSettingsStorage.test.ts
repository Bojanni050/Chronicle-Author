import { beforeEach, describe, expect, it } from 'vitest';
import type { AiProviderSettings, RemoteAiProviderId } from '../../../types/assistant';
import {
  AI_PROVIDER_SETTINGS_KEY,
  DEFAULT_AI_PROVIDER_SETTINGS,
  getAiProviderConfigError,
  loadAiProviderSettings,
  normalizeAiProviderSettings,
  saveAiProviderSettings,
} from '../aiProviderSettingsStorage';
import { ASSISTANT_SETTINGS_KEY } from '../assistantSettingsStorage';
import { GHOSTWRITER_SETTINGS_KEY } from '../ghostwriterSettingsStorage';

function remoteSettings(provider: RemoteAiProviderId): AiProviderSettings {
  return normalizeAiProviderSettings({
    ...DEFAULT_AI_PROVIDER_SETTINGS,
    provider,
    models: { google: 'gemini-test', openrouter: 'openai/test', custom: 'local-test' },
    apiKeys: { google: 'google-secret', openrouter: 'router-secret', custom: 'custom-secret' },
    customEndpoint: 'https://ai.test/v1/chat/completions',
    cloudOptIns: { google: true, openrouter: true, custom: true },
  });
}

describe('AI provider settings', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    const storage: Storage = {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: key => values.get(key) ?? null,
      key: index => [...values.keys()][index] ?? null,
      removeItem: key => { values.delete(key); },
      setItem: (key, value) => { values.set(key, String(value)); },
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
  });

  it('defaults to local and does not inherit other AI opt-ins', () => {
    window.localStorage.setItem(ASSISTANT_SETTINGS_KEY, JSON.stringify({ enabled: true, semanticOptIn: true }));
    window.localStorage.setItem(GHOSTWRITER_SETTINGS_KEY, JSON.stringify({ enabled: true, modelOptIn: true }));
    const settings = loadAiProviderSettings();
    expect(settings.provider).toBe('local');
    expect(settings.cloudOptIns).toEqual({ google: false, openrouter: false, custom: false });
    expect(settings.apiKeys).toEqual({ google: '', openrouter: '', custom: '' });
  });

  it('round-trips independent provider configurations and recovers from malformed storage', () => {
    const settings = remoteSettings('openrouter');
    saveAiProviderSettings(settings);
    expect(loadAiProviderSettings()).toEqual(settings);
    expect(JSON.parse(window.localStorage.getItem(AI_PROVIDER_SETTINGS_KEY) || '{}').provider).toBe('openrouter');

    window.localStorage.setItem(AI_PROVIDER_SETTINGS_KEY, '{not-json');
    expect(loadAiProviderSettings()).toEqual(DEFAULT_AI_PROVIDER_SETTINGS);
  });

  it('validates models, keys, and custom endpoint transport', () => {
    const google = remoteSettings('google');
    expect(getAiProviderConfigError(google)).toBeNull();
    expect(getAiProviderConfigError({
      ...google,
      models: { ...google.models, google: '' },
    })).toBe('missing-model');
    expect(getAiProviderConfigError({
      ...google,
      apiKeys: { ...google.apiKeys, google: '' },
    })).toBe('missing-api-key');

    const custom = remoteSettings('custom');
    expect(getAiProviderConfigError(custom)).toBeNull();
    expect(getAiProviderConfigError({ ...custom, customEndpoint: '' })).toBe('missing-endpoint');
    expect(getAiProviderConfigError({ ...custom, customEndpoint: 'not a url' })).toBe('invalid-endpoint');
    expect(getAiProviderConfigError({ ...custom, customEndpoint: 'https://user:pass@ai.test/v1' })).toBe('invalid-endpoint');
    expect(getAiProviderConfigError({ ...custom, customEndpoint: 'http://ai.test/v1' })).toBe('insecure-endpoint');
    expect(getAiProviderConfigError({ ...custom, customEndpoint: 'http://localhost:8080/v1' })).toBeNull();
    expect(getAiProviderConfigError({ ...custom, customEndpoint: 'http://127.0.0.1:8080/v1' })).toBeNull();
  });
});
