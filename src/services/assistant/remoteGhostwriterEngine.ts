import type {
  AiProviderSettings,
  GhostwriterMessage,
  RemoteAiProviderId,
} from '../../types/assistant';
import { nativeFetch } from '../cloud/webdavClient';
import { getAiProviderConfigError } from './aiProviderSettingsStorage';
import { GHOSTWRITER_MAX_NEW_TOKENS } from './ghostwriterConfig';
import { extractGhostwriterText } from './ghostwriterService';

const GOOGLE_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export interface RemoteGhostwriterRequest {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  bodyJson: string;
  payloadPreview: string;
}

export interface RemoteGhostwriterGenerateOptions {
  acknowledgedPayload: string;
  signal?: AbortSignal;
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : null;
}

function requireRemoteProvider(settings: AiProviderSettings): RemoteAiProviderId {
  if (settings.provider === 'local') throw new Error('local-provider');
  const configError = getAiProviderConfigError(settings);
  if (configError) throw new Error(configError);
  return settings.provider;
}

function createGoogleBody(messages: GhostwriterMessage[]): Record<string, unknown> {
  const systemText = messages
    .filter(message => message.role === 'system')
    .map(message => message.content)
    .join('\n\n');
  const contents = messages
    .filter(message => message.role !== 'system')
    .map(message => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));
  return {
    contents,
    ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    generationConfig: {
      maxOutputTokens: GHOSTWRITER_MAX_NEW_TOKENS,
      temperature: 0.7,
      topP: 0.9,
    },
  };
}

/**
 * Builds the request and its acknowledgement preview from one source of truth.
 * Credentials are added only for execution and are never present in the preview.
 */
export function createRemoteGhostwriterRequest(
  messages: GhostwriterMessage[],
  settings: AiProviderSettings,
  includeCredentials = false
): RemoteGhostwriterRequest {
  const provider = requireRemoteProvider(settings);
  const model = settings.models[provider].trim();
  const apiKey = settings.apiKeys[provider].trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let url: string;
  let body: Record<string, unknown>;
  let credential: string;

  if (provider === 'google') {
    url = `${GOOGLE_ENDPOINT}/${encodeURIComponent(model)}:generateContent`;
    body = createGoogleBody(messages);
    credential = apiKey ? 'x-goog-api-key (API key hidden)' : 'x-goog-api-key (not configured)';
    if (includeCredentials) headers['x-goog-api-key'] = apiKey;
  } else {
    url = provider === 'openrouter' ? OPENROUTER_ENDPOINT : settings.customEndpoint.trim();
    body = {
      model,
      messages,
      max_tokens: GHOSTWRITER_MAX_NEW_TOKENS,
      temperature: 0.7,
      top_p: 0.9,
    };
    credential = apiKey
      ? 'Authorization: Bearer (API key hidden)'
      : 'No API key configured';
    if (includeCredentials && apiKey) headers.Authorization = `Bearer ${apiKey}`;
  }

  const bodyJson = JSON.stringify(body);
  const payloadPreview = JSON.stringify({
    provider,
    endpoint: url,
    method: 'POST' as const,
    credential,
    bodyJson,
  }, null, 2);

  return { url, method: 'POST', headers, bodyJson, payloadPreview };
}

export function createRemoteGhostwriterPayloadPreview(
  messages: GhostwriterMessage[],
  settings: AiProviderSettings
): string {
  return createRemoteGhostwriterRequest(messages, settings, false).payloadPreview;
}

function extractGoogleText(payload: unknown): string {
  const root = asRecord(payload);
  const candidates = root?.candidates;
  if (!Array.isArray(candidates)) return '';
  const candidate = asRecord(candidates[0]);
  const content = asRecord(candidate?.content);
  if (!Array.isArray(content?.parts)) return '';
  return content.parts
    .map(part => asRecord(part)?.text)
    .filter((text): text is string => typeof text === 'string')
    .join('');
}

function extractOpenAiText(payload: unknown): string {
  const root = asRecord(payload);
  const choices = root?.choices;
  if (!Array.isArray(choices)) return '';
  const choice = asRecord(choices[0]);
  const message = asRecord(choice?.message);
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map(part => asRecord(part)?.text)
    .filter((text): text is string => typeof text === 'string')
    .join('');
}

function redactSecrets(value: string, settings: AiProviderSettings): string {
  return Object.values(settings.apiKeys).reduce((result, key) => {
    const secret = key.trim();
    return secret ? result.split(secret).join('[hidden]') : result;
  }, value);
}

export async function generateRemoteGhostwriterText(
  messages: GhostwriterMessage[],
  settings: AiProviderSettings,
  options: RemoteGhostwriterGenerateOptions
): Promise<string> {
  const provider = requireRemoteProvider(settings);
  if (!settings.cloudOptIns[provider]) throw new Error('Assistant access denied: cloud-consent');

  const request = createRemoteGhostwriterRequest(messages, settings, true);
  if (!options.acknowledgedPayload || options.acknowledgedPayload !== request.payloadPreview) {
    throw new Error('Assistant access denied: payload-ack');
  }

  const fetcher = options.fetchImpl || nativeFetch;
  const response = await fetcher(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.bodyJson,
    signal: options.signal,
  });
  if (!response.ok) {
    const details = redactSecrets((await response.text()).slice(0, 500), settings);
    throw new Error(`Provider request failed (HTTP ${response.status})${details ? `: ${details}` : ''}`);
  }

  const payload = await response.json() as unknown;
  const generated = provider === 'google'
    ? extractGoogleText(payload)
    : extractOpenAiText(payload);
  const text = extractGhostwriterText({ generated_text: generated });
  if (!text) throw new Error('The remote provider returned no usable text');
  return text;
}
