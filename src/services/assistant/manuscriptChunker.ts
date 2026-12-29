import type {
  ManuscriptBlock,
  ManuscriptChapterSnapshot,
  ManuscriptChunk,
  ManuscriptSnapshot,
} from '../../types/assistant';
import { createManuscriptSource, MANUSCRIPT_EXTRACTOR_VERSION } from './manuscriptSnapshotService';
import { hashText, normalizeWhitespace } from './textUtils';

export const MANUSCRIPT_CHUNKER_VERSION = 1;
export const DEFAULT_CHUNK_CHARS = 1200;

interface ChunkPiece {
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
}

function splitBlock(block: ManuscriptBlock, maxChars: number): ChunkPiece[] {
  if (block.text.length <= maxChars) {
    return [{
      blockIndex: block.blockIndex,
      startOffset: block.startOffset,
      endOffset: block.endOffset,
      text: block.text,
    }];
  }

  const pieces: ChunkPiece[] = [];
  let start = 0;
  while (start < block.text.length) {
    let end = Math.min(start + maxChars, block.text.length);
    if (end < block.text.length) {
      const minimumEnd = start + Math.floor(maxChars * 0.6);
      const lastSpace = block.text.lastIndexOf(' ', end);
      if (lastSpace >= minimumEnd) end = lastSpace;
    }

    while (start < end && /\s/.test(block.text[start])) start += 1;
    while (end > start && /\s/.test(block.text[end - 1])) end -= 1;
    if (end <= start) break;

    pieces.push({
      blockIndex: block.blockIndex,
      startOffset: block.startOffset + start,
      endOffset: block.startOffset + end,
      text: block.text.slice(start, end),
    });
    start = end;
  }

  return pieces;
}

export function chunkChapter(
  chapter: ManuscriptChapterSnapshot,
  bookKey: string,
  maxChars = DEFAULT_CHUNK_CHARS
): ManuscriptChunk[] {
  const safeMax = Math.max(200, maxChars);
  const pieces = chapter.blocks.flatMap(block => splitBlock(block, safeMax));
  const chunks: ManuscriptChunk[] = [];
  let current: ChunkPiece[] = [];
  let currentLength = 0;

  const flush = () => {
    if (current.length === 0) return;
    const first = current[0];
    const last = current[current.length - 1];
    const text = current.map(piece => piece.text).join('\n');
    const source = createManuscriptSource(
      chapter,
      bookKey,
      first.startOffset,
      last.endOffset,
      first.blockIndex
    );
    source.quote = normalizeWhitespace(chapter.text.slice(first.startOffset, last.endOffset)).slice(0, 500);

    chunks.push({
      id: `chunk-${hashText(`${bookKey}|${chapter.id}|${first.startOffset}|${last.endOffset}|${text}`)}`,
      bookKey,
      chapterId: chapter.id,
      chapterOrder: chapter.order,
      blockIndex: first.blockIndex,
      startOffset: first.startOffset,
      endOffset: last.endOffset,
      text,
      source,
    });
    current = [];
    currentLength = 0;
  };

  pieces.forEach(piece => {
    const addedLength = piece.text.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && currentLength + addedLength > safeMax) flush();
    current.push(piece);
    currentLength += piece.text.length + (current.length > 1 ? 1 : 0);
    if (piece.text.length >= safeMax) flush();
  });
  flush();

  return chunks;
}

export function chunkManuscriptSnapshot(
  snapshot: ManuscriptSnapshot,
  maxChars = DEFAULT_CHUNK_CHARS
): ManuscriptChunk[] {
  return snapshot.chapters.flatMap(chapter => chunkChapter(chapter, snapshot.bookKey, maxChars));
}

export function createAssistantCacheKey(input: {
  bookKey: string;
  chapterId: string;
  textHash: string;
  modelId: string;
  modelRevision: string;
  dtype: string;
}): string {
  return [
    input.bookKey,
    input.chapterId,
    input.textHash,
    input.modelId,
    input.modelRevision,
    input.dtype,
    `chunk-${MANUSCRIPT_CHUNKER_VERSION}`,
    `extract-${MANUSCRIPT_EXTRACTOR_VERSION}`,
  ].map(encodeURIComponent).join(':');
}
