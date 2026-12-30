export type AssistantCapability =
  | 'search'
  | 'analyze'
  | 'suggest'
  | 'embed'
  | 'draft'
  | 'rewrite';

export type AssistantProviderKind = 'deterministic' | 'local-onnx' | 'remote';
export type AssistantProcessingLocation = 'device' | 'cloud';
export type AssistantDataScope = 'manuscript' | 'codex' | 'timeline' | 'query';

export interface AssistantProviderDescriptor {
  id: string;
  name: string;
  kind: AssistantProviderKind;
  processingLocation: AssistantProcessingLocation;
  capabilities: AssistantCapability[];
  dataScopes: AssistantDataScope[];
  enabledByDefault: boolean;
}

export interface AssistantAccessRequest {
  provider: AssistantProviderDescriptor;
  providerEnabled: boolean;
  capability: AssistantCapability;
  dataScopes: AssistantDataScope[];
  cloudConsentGiven?: boolean;
  payloadAcknowledged?: boolean;
  payloadPreview?: string;
  acknowledgedPayloadPreview?: string;
}

export type AssistantAccessResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: 'disabled' | 'capability' | 'scope' | 'cloud-consent' | 'payload-ack';
    };

export interface AssistantSettings {
  version: 1;
  enabled: boolean;
  semanticOptIn: boolean;
  localModelId: string;
}

export interface GhostwriterSettings {
  version: 1;
  enabled: boolean;
  modelOptIn: boolean;
}

export type RemoteAiProviderId = 'google' | 'openrouter' | 'custom';
export type AiProviderId = 'local' | RemoteAiProviderId;

export interface AiProviderSettings {
  version: 1;
  provider: AiProviderId;
  models: Record<RemoteAiProviderId, string>;
  apiKeys: Record<RemoteAiProviderId, string>;
  customEndpoint: string;
  cloudOptIns: Record<RemoteAiProviderId, boolean>;
}

export type AiProviderConfigError =
  | 'missing-model'
  | 'missing-api-key'
  | 'missing-endpoint'
  | 'invalid-endpoint'
  | 'insecure-endpoint';

export interface GhostwriterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type GhostwriterInsertMode = 'cursor' | 'append';

export interface GhostwriterInsertInput {
  chapterId: string;
  text: string;
  mode: GhostwriterInsertMode;
}

export interface GhostwriterInsertRequest extends GhostwriterInsertInput {
  requestId: number;
}

export type AssistantSourceType = 'manuscript' | 'codex' | 'timeline';

export interface SourceRef {
  sourceType: AssistantSourceType;
  bookKey: string;
  quote: string;
  label?: string;
  chapterId?: string;
  chapterOrder?: number;
  blockIndex?: number;
  startOffset?: number;
  endOffset?: number;
  entityId?: string;
  timelineEventId?: string;
}

export interface ManuscriptBlock {
  id: string;
  bookKey: string;
  chapterId: string;
  chapterOrder: number;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
  /** Lowercase source tag, when available, for narrative-only analyses. */
  tagName?: string;
  source: SourceRef;
}

export interface ManuscriptChapterSnapshot {
  id: string;
  order: number;
  title: string;
  text: string;
  textHash: string;
  blocks: ManuscriptBlock[];
}

export interface ManuscriptSnapshot {
  bookKey: string;
  fingerprint: string;
  chapters: ManuscriptChapterSnapshot[];
  blocks: ManuscriptBlock[];
}

export interface ManuscriptChunk {
  id: string;
  bookKey: string;
  chapterId: string;
  chapterOrder: number;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
  source: SourceRef;
}

export interface AssistantSearchResult {
  chunk: ManuscriptChunk;
  score: number;
  lexicalScore: number;
  semanticScore?: number;
  matchedTerms: string[];
  excerpt: string;
}

export interface AssistantSearchOptions {
  limit?: number;
  order?: 'relevance' | 'manuscript';
}

export type StoryIssueRule =
  | 'attribute-conflict'
  | 'alias-collision'
  | 'timeline-overlap';

export interface StoryIssue {
  id: string;
  ruleId: StoryIssueRule;
  rulePackVersion: string;
  confidence: 'low' | 'medium' | 'high';
  title: string;
  description: string;
  evidence: SourceRef[];
}

export type StoryThreadKind = 'open-promise' | 'character-absence';

export interface StoryThreadCommentTarget {
  chapterId: string;
  selectedText: string;
  suggestedComment: string;
  source: SourceRef;
}

/**
 * A review candidate, not an editorial fact. The fingerprint lets the UI
 * distinguish current results from results produced for an older manuscript.
 */
export interface StoryThreadFinding {
  id: string;
  kind: StoryThreadKind;
  rulePackVersion: string;
  bookKey: string;
  manuscriptFingerprint: string;
  confidence: 'low' | 'medium' | 'high';
  title: string;
  description: string;
  evidence: SourceRef[];
  commentTarget: StoryThreadCommentTarget;
}

export interface StoryThreadAnalysis {
  bookKey: string;
  manuscriptFingerprint: string;
  rulePackVersion: string;
  findings: StoryThreadFinding[];
}

export interface StoryThreadAnalysisOptions {
  /** Number of consecutive chapters without a unique name/alias match. */
  absenceChapterThreshold?: number;
}

interface CodexSuggestionBase {
  id: string;
  confidence: 'low' | 'medium' | 'high';
  occurrenceCount: number;
  evidence: SourceRef;
}

export interface CharacterCodexSuggestion extends CodexSuggestionBase {
  kind: 'character';
  name: string;
  aliases: string[];
}

export interface LocationCodexSuggestion extends CodexSuggestionBase {
  kind: 'location';
  name: string;
  aliases: string[];
}

export interface AliasCodexSuggestion extends CodexSuggestionBase {
  kind: 'alias';
  entityType: 'character' | 'location';
  entityId: string;
  entityName: string;
  alias: string;
}

export interface TimelineEventCodexSuggestion extends CodexSuggestionBase {
  kind: 'timeline-event';
  title: string;
  description: string;
}

export type CodexSuggestion =
  | CharacterCodexSuggestion
  | LocationCodexSuggestion
  | AliasCodexSuggestion
  | TimelineEventCodexSuggestion;

export interface SourceNavigationRequest {
  requestId: number;
  source: SourceRef;
}

export interface EmbeddedChapterIndex {
  cacheKey: string;
  bookKey: string;
  chapterId: string;
  textHash: string;
  modelId: string;
  modelRevision: string;
  dtype: string;
  chunkerVersion: number;
  extractorVersion: number;
  chunks: ManuscriptChunk[];
  vectors: Float32Array[];
}

export type AssistantEngineStatus = {
  state: 'idle' | 'loading' | 'ready' | 'error';
  device?: 'webgpu' | 'wasm';
  progress: number;
  message?: string;
};
