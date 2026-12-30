import type {
  AssistantAccessRequest,
  AssistantAccessResult,
  AssistantProviderDescriptor,
  AiProviderId,
} from '../../types/assistant';

export const DETERMINISTIC_ASSISTANT_PROVIDER: AssistantProviderDescriptor = {
  id: 'deterministic-local',
  name: 'Chronicle deterministic analysis',
  kind: 'deterministic',
  processingLocation: 'device',
  capabilities: ['search', 'analyze', 'suggest'],
  dataScopes: ['manuscript', 'codex', 'timeline', 'query'],
  enabledByDefault: false,
};

export const LOCAL_EMBEDDING_PROVIDER: AssistantProviderDescriptor = {
  id: 'local-onnx-embeddings',
  name: 'Local ONNX embeddings',
  kind: 'local-onnx',
  processingLocation: 'device',
  capabilities: ['embed', 'search'],
  dataScopes: ['manuscript', 'query'],
  enabledByDefault: false,
};

export const LOCAL_GHOSTWRITER_PROVIDER: AssistantProviderDescriptor = {
  id: 'local-onnx-ghostwriter',
  name: 'Local ONNX ghostwriter',
  kind: 'local-onnx',
  processingLocation: 'device',
  capabilities: ['draft', 'rewrite'],
  dataScopes: ['manuscript', 'query'],
  enabledByDefault: false,
};

export const GOOGLE_GHOSTWRITER_PROVIDER: AssistantProviderDescriptor = {
  id: 'google-gemini-ghostwriter',
  name: 'Google Gemini ghostwriter',
  kind: 'remote',
  processingLocation: 'cloud',
  capabilities: ['draft', 'rewrite'],
  dataScopes: ['manuscript', 'query'],
  enabledByDefault: false,
};

export const OPENROUTER_GHOSTWRITER_PROVIDER: AssistantProviderDescriptor = {
  id: 'openrouter-ghostwriter',
  name: 'OpenRouter ghostwriter',
  kind: 'remote',
  processingLocation: 'cloud',
  capabilities: ['draft', 'rewrite'],
  dataScopes: ['manuscript', 'query'],
  enabledByDefault: false,
};

export const CUSTOM_GHOSTWRITER_PROVIDER: AssistantProviderDescriptor = {
  id: 'custom-endpoint-ghostwriter',
  name: 'Custom endpoint ghostwriter',
  kind: 'remote',
  processingLocation: 'cloud',
  capabilities: ['draft', 'rewrite'],
  dataScopes: ['manuscript', 'query'],
  enabledByDefault: false,
};

const GHOSTWRITER_PROVIDERS: Record<AiProviderId, AssistantProviderDescriptor> = {
  local: LOCAL_GHOSTWRITER_PROVIDER,
  google: GOOGLE_GHOSTWRITER_PROVIDER,
  openrouter: OPENROUTER_GHOSTWRITER_PROVIDER,
  custom: CUSTOM_GHOSTWRITER_PROVIDER,
};

export function getGhostwriterProviderDescriptor(
  provider: AiProviderId
): AssistantProviderDescriptor {
  return GHOSTWRITER_PROVIDERS[provider];
}

export const ASSISTANT_PROVIDER_REGISTRY: AssistantProviderDescriptor[] = [
  DETERMINISTIC_ASSISTANT_PROVIDER,
  LOCAL_EMBEDDING_PROVIDER,
  LOCAL_GHOSTWRITER_PROVIDER,
  GOOGLE_GHOSTWRITER_PROVIDER,
  OPENROUTER_GHOSTWRITER_PROVIDER,
  CUSTOM_GHOSTWRITER_PROVIDER,
];

export function evaluateAssistantAccess(request: AssistantAccessRequest): AssistantAccessResult {
  const { provider } = request;
  if (!providerEnabled(request)) return { allowed: false, reason: 'disabled' };
  if (!provider.capabilities.includes(request.capability)) {
    return { allowed: false, reason: 'capability' };
  }
  if (request.dataScopes.some(scope => !provider.dataScopes.includes(scope))) {
    return { allowed: false, reason: 'scope' };
  }

  if (provider.processingLocation === 'cloud') {
    if (!request.cloudConsentGiven) return { allowed: false, reason: 'cloud-consent' };
    if (
      !request.payloadAcknowledged
      || !request.payloadPreview
      || request.payloadPreview !== request.acknowledgedPayloadPreview
    ) {
      return { allowed: false, reason: 'payload-ack' };
    }
  }

  return { allowed: true };
}

function providerEnabled(request: AssistantAccessRequest): boolean {
  return request.providerEnabled;
}

export function assertAssistantAccess(request: AssistantAccessRequest): void {
  const result = evaluateAssistantAccess(request);
  if (!result.allowed) throw new Error(`Assistant access denied: ${result.reason}`);
}

export interface AssistantPayloadPreview {
  query?: string;
  manuscriptPassages?: string[];
  codexEntries?: string[];
  timelineEntries?: string[];
}

/** Serializes the exact data structure a future remote adapter may transmit. */
export function createAssistantPayloadPreview(payload: AssistantPayloadPreview): string {
  return JSON.stringify(payload, null, 2);
}
