import { describe, expect, it } from 'vitest';
import { createManuscriptSnapshot } from '../manuscriptSnapshotService';
import {
  chunkManuscriptSnapshot,
  createAssistantCacheKey,
} from '../manuscriptChunker';
import {
  rankHybridChunkCollection,
  searchManuscript,
} from '../searchService';
import { cosineSimilarity } from '../textUtils';
import { createTestBook, createTestChapter } from './fixtures';

describe('chunking and lexical search', () => {
  it('preserves exact source offsets for every chunk, including long paragraphs', () => {
    const book = createTestBook();
    book.chapters.push(createTestChapter('chapter-long', 3, 'Long', `<p>${'word '.repeat(600)}</p>`));
    const snapshot = createManuscriptSnapshot(book);
    const chunks = chunkManuscriptSnapshot(snapshot);

    expect(chunks.length).toBeGreaterThan(snapshot.chapters.length);
    chunks.forEach(chunk => {
      const chapter = snapshot.chapters.find(item => item.id === chunk.chapterId)!;
      expect(chapter.text.slice(chunk.startOffset, chunk.endOffset)).toBe(chunk.text);
      expect(chunk.source.chapterId).toBe(chunk.chapterId);
      expect(chunk.source.quote.length).toBeGreaterThan(0);
    });
  });

  it('creates deterministic cache keys that include content and model versions', () => {
    const input = {
      bookKey: 'book-1',
      chapterId: 'chapter-1',
      textHash: 'text-1',
      modelId: 'model-1',
      modelRevision: 'revision-1',
      dtype: 'q8',
    };
    expect(createAssistantCacheKey(input)).toBe(createAssistantCacheKey(input));
    expect(createAssistantCacheKey({ ...input, textHash: 'text-2' })).not.toBe(createAssistantCacheKey(input));
    expect(createAssistantCacheKey({ ...input, modelRevision: 'revision-2' })).not.toBe(createAssistantCacheKey(input));
  });

  it('finds exact terms and can return them in manuscript order', () => {
    const snapshot = createManuscriptSnapshot(createTestBook());
    const results = searchManuscript(snapshot, 'where is the letter?', { order: 'manuscript' });

    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].chunk.chapterId).toBe('chapter-1');
    expect(results.some(result => result.chunk.chapterId === 'chapter-2')).toBe(true);
    expect(results.every(result => result.matchedTerms.includes('letter'))).toBe(true);
  });
});

describe('hybrid ranking', () => {
  it('keeps exact lexical matches even when their semantic score is low', () => {
    const snapshot = createManuscriptSnapshot(createTestBook());
    const chunks = chunkManuscriptSnapshot(snapshot);
    const vectors = chunks.map((_chunk, index) => (
      index === 0 ? new Float32Array([0, 1]) : new Float32Array([1, 0])
    ));
    const results = rankHybridChunkCollection(
      chunks,
      vectors,
      new Float32Array([1, 0]),
      'letter'
    );
    const lexicalResult = results.find(result => result.chunk.chapterId === 'chapter-1');

    expect(lexicalResult).toBeDefined();
    expect(lexicalResult?.lexicalScore).toBeGreaterThan(0);
    expect(lexicalResult?.semanticScore).toBe(0);
  });

  it('uses a relative semantic threshold for candidates without lexical matches', () => {
    const snapshot = createManuscriptSnapshot(createTestBook());
    const chunks = chunkManuscriptSnapshot(snapshot);
    const vectors = chunks.map((_chunk, index) => {
      if (index === 0) return new Float32Array([1, 0]);
      if (index === 1) return new Float32Array([0.95, 0.05]);
      return new Float32Array([0, 1]);
    });
    const results = rankHybridChunkCollection(
      chunks,
      vectors,
      new Float32Array([1, 0]),
      'term-that-does-not-occur'
    );

    expect(results).toHaveLength(2);
    expect(results.every(result => typeof result.semanticScore === 'number')).toBe(true);
  });

  it('rejects mismatched chunk and vector collections', () => {
    const snapshot = createManuscriptSnapshot(createTestBook());
    const chunks = chunkManuscriptSnapshot(snapshot);
    expect(() => rankHybridChunkCollection(chunks, [], new Float32Array([1, 0]), 'letter')).toThrow();
  });

  it('computes normalized cosine similarity', () => {
    expect(cosineSimilarity(new Float32Array([1, 0]), new Float32Array([1, 0]))).toBe(1);
    expect(cosineSimilarity(new Float32Array([1, 0]), new Float32Array([0, 1]))).toBe(0);
  });
});
