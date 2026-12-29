import { beforeEach, describe, expect, it } from 'vitest';
import type { AssistantAccessRequest, AssistantProviderDescriptor } from '../../../types/assistant';
import {
  createAssistantPayloadPreview,
  DETERMINISTIC_ASSISTANT_PROVIDER,
  evaluateAssistantAccess,
  LOCAL_EMBEDDING_PROVIDER,
} from '../providerRegistry';
import {
  ASSISTANT_SETTINGS_KEY,
  DEFAULT_ASSISTANT_SETTINGS,
  loadAssistantSettings,
  saveAssistantSettings,
} from '../assistantSettingsStorage';

const remoteProvider: AssistantProviderDescriptor = {
  id: 'remote-test',
  name: 'Remote test provider',
  kind: 'remote',
  processingLocation: 'cloud',
  capabilities: ['draft'],
  dataScopes: ['manuscript'],
  enabledByDefault: false,
};

function localRequest(overrides: Partial<AssistantAccessRequest> = {}): AssistantAccessRequest {
  return {
    provider: DETERMINISTIC_ASSISTANT_PROVIDER,
    providerEnabled: true,
    capability: 'search',
    dataScopes: ['manuscript'],
    ...overrides,
  };
}

describe('assistant provider access', () => {
  it('is disabled by default and enforces capabilities and data scopes', () => {
    expect(DETERMINISTIC_ASSISTANT_PROVIDER.enabledByDefault).toBe(false);
    expect(LOCAL_EMBEDDING_PROVIDER.enabledByDefault).toBe(false);
    expect(evaluateAssistantAccess(localRequest({ providerEnabled: false }))).toEqual({
      allowed: false,
      reason: 'disabled',
    });
    expect(evaluateAssistantAccess(localRequest({
      provider: LOCAL_EMBEDDING_PROVIDER,
      capability: 'draft',
    }))).toEqual({ allowed: false, reason: 'capability' });
    expect(evaluateAssistantAccess(localRequest({
      provider: LOCAL_EMBEDDING_PROVIDER,
      capability: 'embed',
      dataScopes: ['codex'],
    }))).toEqual({ allowed: false, reason: 'scope' });
  });

  it('requires cloud consent and an exact acknowledged payload preview', () => {
    const payloadPreview = createAssistantPayloadPreview({
      query: 'Continue this scene',
      manuscriptPassages: ['The exact selected passage'],
    });
    const base = localRequest({
      provider: remoteProvider,
      capability: 'draft',
      payloadPreview,
    });

    expect(evaluateAssistantAccess(base)).toEqual({ allowed: false, reason: 'cloud-consent' });
    expect(evaluateAssistantAccess({ ...base, cloudConsentGiven: true })).toEqual({
      allowed: false,
      reason: 'payload-ack',
    });
    expect(evaluateAssistantAccess({
      ...base,
      cloudConsentGiven: true,
      payloadAcknowledged: true,
      acknowledgedPayloadPreview: `${payloadPreview}\nextra text`,
    })).toEqual({ allowed: false, reason: 'payload-ack' });
    expect(evaluateAssistantAccess({
      ...base,
      cloudConsentGiven: true,
      payloadAcknowledged: true,
      acknowledgedPayloadPreview: payloadPreview,
    })).toEqual({ allowed: true });
  });
});

describe('assistant settings', () => {
  let storage: Storage;

  beforeEach(() => {
    const values = new Map<string, string>();
    storage = {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: key => values.get(key) ?? null,
      key: index => [...values.keys()][index] ?? null,
      removeItem: key => { values.delete(key); },
      setItem: (key, value) => { values.set(key, String(value)); },
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
  });

  it('defaults to disabled with semantic AI opt-in disabled', () => {
    const settings = loadAssistantSettings();
    expect(settings.enabled).toBe(false);
    expect(settings.semanticOptIn).toBe(false);
  });

  it('round-trips explicit choices and recovers from malformed storage', () => {
    saveAssistantSettings({
      ...DEFAULT_ASSISTANT_SETTINGS,
      enabled: true,
      semanticOptIn: true,
    });
    expect(loadAssistantSettings().enabled).toBe(true);
    expect(loadAssistantSettings().semanticOptIn).toBe(true);

    window.localStorage.setItem(ASSISTANT_SETTINGS_KEY, '{not-json');
    expect(loadAssistantSettings()).toEqual(DEFAULT_ASSISTANT_SETTINGS);
  });
});
