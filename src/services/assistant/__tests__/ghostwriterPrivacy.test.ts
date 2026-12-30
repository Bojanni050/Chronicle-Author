import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GHOSTWRITER_SETTINGS,
  GHOSTWRITER_SETTINGS_KEY,
  loadGhostwriterSettings,
  saveGhostwriterSettings,
} from '../ghostwriterSettingsStorage';
import {
  evaluateAssistantAccess,
  LOCAL_GHOSTWRITER_PROVIDER,
} from '../providerRegistry';
import { ASSISTANT_SETTINGS_KEY } from '../assistantSettingsStorage';

describe('ghostwriter privacy and settings', () => {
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

  it('is separately disabled by default and does not inherit semantic opt-in', () => {
    window.localStorage.setItem(ASSISTANT_SETTINGS_KEY, JSON.stringify({
      version: 1,
      enabled: true,
      semanticOptIn: true,
      localModelId: 'Xenova/multilingual-e5-small',
    }));

    expect(loadGhostwriterSettings()).toEqual(DEFAULT_GHOSTWRITER_SETTINGS);
    expect(LOCAL_GHOSTWRITER_PROVIDER.enabledByDefault).toBe(false);
    expect(LOCAL_GHOSTWRITER_PROVIDER.processingLocation).toBe('device');
    expect(LOCAL_GHOSTWRITER_PROVIDER.capabilities).toEqual(['draft', 'rewrite']);
  });

  it('round-trips explicit choices and recovers from malformed storage', () => {
    saveGhostwriterSettings({ version: 1, enabled: true, modelOptIn: true });
    expect(loadGhostwriterSettings()).toEqual({ version: 1, enabled: true, modelOptIn: true });

    window.localStorage.setItem(GHOSTWRITER_SETTINGS_KEY, '{not-json');
    expect(loadGhostwriterSettings()).toEqual(DEFAULT_GHOSTWRITER_SETTINGS);
  });

  it('enforces the local provider opt-in and data scopes without requiring cloud consent', () => {
    const base = {
      provider: LOCAL_GHOSTWRITER_PROVIDER,
      providerEnabled: true,
      capability: 'draft' as const,
      dataScopes: ['manuscript', 'query'] as Array<'manuscript' | 'query'>,
    };
    expect(evaluateAssistantAccess({ ...base, providerEnabled: false })).toEqual({
      allowed: false,
      reason: 'disabled',
    });
    expect(evaluateAssistantAccess(base)).toEqual({ allowed: true });
    expect(evaluateAssistantAccess({
      ...base,
      dataScopes: ['codex'],
    })).toEqual({ allowed: false, reason: 'scope' });
  });
});
