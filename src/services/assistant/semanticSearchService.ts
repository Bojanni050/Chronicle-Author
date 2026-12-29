import type {
  AssistantEngineStatus,
  AssistantSearchOptions,
  AssistantSearchResult,
  EmbeddedChapterIndex,
  ManuscriptChapterSnapshot,
  ManuscriptChunk,
  ManuscriptSnapshot,
} from '../../types/assistant';
import {
  loadEmbeddedChapterIndex,
  saveEmbeddedChapterIndex,
} from './assistantIndexStorage';
import { DEFAULT_LOCAL_MODEL_ID } from './assistantSettingsStorage';
import {
  chunkChapter,
  createAssistantCacheKey,
  MANUSCRIPT_CHUNKER_VERSION,
} from './manuscriptChunker';
import { MANUSCRIPT_EXTRACTOR_VERSION } from './manuscriptSnapshotService';
import {
  embedTexts,
  LOCAL_MODEL_DTYPE,
  LOCAL_MODEL_REVISION,
} from './localEmbeddingEngine';
import { rankHybridChunkCollection } from './searchService';
import { normalizeWhitespace } from './textUtils';

export interface SemanticSearchOptions extends AssistantSearchOptions {
  modelId?: string;
  allowDownload?: boolean;
  signal?: AbortSignal;
  onStatus?: (status: AssistantEngineStatus) => void;
  onProgress?: (current: number, total: number, chapterTitle: string) => void;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const error = new Error('The semantic search was aborted');
  error.name = 'AbortError';
  throw error;
}

export async function getOrCreateChapterEmbeddings(
  chapter: ManuscriptChapterSnapshot,
  bookKey: string,
  options: SemanticSearchOptions = {}
): Promise<EmbeddedChapterIndex> {
  const modelId = options.modelId || DEFAULT_LOCAL_MODEL_ID;
  const chunks = chunkChapter(chapter, bookKey);
  const cacheKey = createAssistantCacheKey({
    bookKey,
    chapterId: chapter.id,
    textHash: chapter.textHash,
    modelId,
    modelRevision: LOCAL_MODEL_REVISION,
    dtype: LOCAL_MODEL_DTYPE,
  });

  try {
    const cached = await loadEmbeddedChapterIndex(cacheKey);
    if (cached && cached.chunks.length === chunks.length && cached.vectors.length === chunks.length) {
      return cached;
    }
  } catch {
    // Search remains available in memory when persistent storage is unavailable.
  }

  const vectors = await embedTexts(chunks.map(chunk => chunk.text), 'passage', {
    modelId,
    allowDownload: options.allowDownload,
    signal: options.signal,
    onStatus: options.onStatus,
  });
  const record: EmbeddedChapterIndex = {
    cacheKey,
    bookKey,
    chapterId: chapter.id,
    textHash: chapter.textHash,
    modelId,
    modelRevision: LOCAL_MODEL_REVISION,
    dtype: LOCAL_MODEL_DTYPE,
    chunkerVersion: MANUSCRIPT_CHUNKER_VERSION,
    extractorVersion: MANUSCRIPT_EXTRACTOR_VERSION,
    chunks,
    vectors,
  };

  try {
    await saveEmbeddedChapterIndex(record);
  } catch {
    // The in-memory result is still valid for this search.
  }
  return record;
}

export async function searchWithLocalEmbeddings(
  snapshot: ManuscriptSnapshot,
  query: string,
  options: SemanticSearchOptions = {}
): Promise<AssistantSearchResult[]> {
  if (!normalizeWhitespace(query)) return [];
  const modelId = options.modelId || DEFAULT_LOCAL_MODEL_ID;
  const allChunks: ManuscriptChunk[] = [];
  const allVectors: Float32Array[] = [];

  for (let index = 0; index < snapshot.chapters.length; index += 1) {
    throwIfAborted(options.signal);
    const chapter = snapshot.chapters[index];
    options.onProgress?.(index, snapshot.chapters.length, chapter.title);
    const record = await getOrCreateChapterEmbeddings(chapter, snapshot.bookKey, {
      ...options,
      modelId,
    });
    allChunks.push(...record.chunks);
    allVectors.push(...record.vectors);
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  throwIfAborted(options.signal);
  const queryVector = (await embedTexts([query], 'query', {
    modelId,
    allowDownload: options.allowDownload,
    signal: options.signal,
    onStatus: options.onStatus,
  }))[0];
  if (!queryVector) return [];

  return rankHybridChunkCollection(allChunks, allVectors, queryVector, query, options);
}
