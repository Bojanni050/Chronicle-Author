import { describe, expect, it } from 'vitest';
import type { AiProviderSettings, GhostwriterMessage, RemoteAiProviderId } from '../../../types/assistant';
import { DEFAULT_AI_PROVIDER_SETTINGS, normalizeAiProviderSettings } from '../aiProviderSettingsStorage';
import { getGhostwriterProviderDescriptor } from '../providerRegistry';
import {
  createRemoteGhostwriterPayloadPreview,
  createRemoteGhostwriterRequest,
  generateRemoteGhostwriterText,
} from '../remoteGhostwriterEngine';

const messages: GhostwriterMessage[] = [
  { role: 'system', content: 'Write plain prose.' },
  { role: 'user', content: 'Continue the scene.' },
];

function settingsFor(provider: RemoteAiProviderId): AiProviderSettings {
  return normalizeAiProviderSettings({
    ...DEFAULT_AI_PROVIDER_SETTINGS,
    provider,
    models: { google: 'gemini test', openrouter: 'openai/test', custom: 'local-test' },
    apiKeys: { google: 'google-secret', openrouter: 'router-secret', custom: 'custom-secret' },
    customEndpoint: 'https://ai.test/v1/chat/completions',
    cloudOptIns: { google: true, openrouter: true, custom: true },
  });
}

function response(payload: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as Response;
}

describe('remote ghostwriter requests', () => {
  it('registers every remote option as a disabled cloud draft provider', () => {
    for (const provider of ['google', 'openrouter', 'custom'] as const) {
      const descriptor = getGhostwriterProviderDescriptor(provider);
      expect(descriptor.processingLocation).toBe('cloud');
      expect(descriptor.enabledByDefault).toBe(false);
      expect(descriptor.capabilities).toEqual(['draft', 'rewrite']);
      expect(descriptor.dataScopes).toEqual(['manuscript', 'query']);
    }
  });

  it('builds the Gemini generateContent request without exposing the key in its preview', () => {
    const settings = settingsFor('google');
    const request = createRemoteGhostwriterRequest(messages, settings, true);
    const body = JSON.parse(request.bodyJson) as Record<string, unknown>;

    expect(request.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini%20test:generateContent');
    expect(request.headers['x-goog-api-key']).toBe('google-secret');
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Write plain prose.' }] });
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'Continue the scene.' }] }]);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 160, temperature: 0.7, topP: 0.9 });
    expect(request.payloadPreview).not.toContain('google-secret');
    expect(request.payloadPreview).toBe(createRemoteGhostwriterPayloadPreview(messages, settings));
  });

  it('builds OpenRouter and custom OpenAI-compatible requests', () => {
    const openrouter = createRemoteGhostwriterRequest(messages, settingsFor('openrouter'), true);
    expect(openrouter.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(openrouter.headers.Authorization).toBe('Bearer router-secret');
    expect(JSON.parse(openrouter.bodyJson)).toEqual({
      model: 'openai/test',
      messages,
      max_tokens: 160,
      temperature: 0.7,
      top_p: 0.9,
    });
    expect(openrouter.payloadPreview).not.toContain('router-secret');

    const customSettings = settingsFor('custom');
    customSettings.apiKeys.custom = '';
    const custom = createRemoteGhostwriterRequest(messages, customSettings, true);
    expect(custom.url).toBe('https://ai.test/v1/chat/completions');
    expect(custom.headers.Authorization).toBeUndefined();
    expect(custom.payloadPreview).toContain('No API key configured');
  });

  it('executes only the exact acknowledged Gemini payload and parses its response', async () => {
    const settings = settingsFor('google');
    const acknowledgedPayload = createRemoteGhostwriterPayloadPreview(messages, settings);
    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      calls.push({ input, init });
      return response({ candidates: [{ content: { parts: [{ text: 'Remote continuation.' }] } }] });
    };

    const result = await generateRemoteGhostwriterText(messages, settings, {
      acknowledgedPayload,
      fetchImpl,
    });

    expect(result).toBe('Remote continuation.');
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.body).toBe(JSON.parse(acknowledgedPayload).bodyJson);
    expect(calls[0].init?.headers).toMatchObject({ 'x-goog-api-key': 'google-secret' });
  });

  it('parses OpenAI-compatible content and enforces consent and exact acknowledgment', async () => {
    const settings = settingsFor('openrouter');
    const acknowledgedPayload = createRemoteGhostwriterPayloadPreview(messages, settings);
    let calls = 0;
    const fetchImpl = async (): Promise<Response> => {
      calls += 1;
      return response({ choices: [{ message: { content: [{ type: 'text', text: 'Router continuation.' }] } }] });
    };

    await expect(generateRemoteGhostwriterText(messages, {
      ...settings,
      cloudOptIns: { ...settings.cloudOptIns, openrouter: false },
    }, { acknowledgedPayload, fetchImpl })).rejects.toThrow('cloud-consent');
    await expect(generateRemoteGhostwriterText(messages, settings, {
      acknowledgedPayload: `${acknowledgedPayload}\nchanged`,
      fetchImpl,
    })).rejects.toThrow('payload-ack');
    expect(calls).toBe(0);

    await expect(generateRemoteGhostwriterText(messages, settings, {
      acknowledgedPayload,
      fetchImpl,
    })).resolves.toBe('Router continuation.');
    expect(calls).toBe(1);
  });

  it('redacts credentials from provider errors', async () => {
    const settings = settingsFor('custom');
    const acknowledgedPayload = createRemoteGhostwriterPayloadPreview(messages, settings);
    const fetchImpl = async (): Promise<Response> => response({
      error: 'custom-secret was rejected',
    }, false, 401);

    try {
      await generateRemoteGhostwriterText(messages, settings, {
        acknowledgedPayload,
        fetchImpl,
      });
      expect.unreachable('The request should have failed');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      expect(message).toContain('[hidden]');
      expect(message).not.toContain('custom-secret');
    }
  });
});
