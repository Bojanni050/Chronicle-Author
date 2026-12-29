import type { EpubBook, EpubChapter } from '../../types/project';
import type {
  ManuscriptBlock,
  ManuscriptChapterSnapshot,
  ManuscriptSnapshot,
  SourceRef,
} from '../../types/assistant';
import { hashText, normalizeWhitespace } from './textUtils';

export const MANUSCRIPT_EXTRACTOR_VERSION = 1;

const BLOCK_SELECTOR = [
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'blockquote',
  'pre',
  'tr',
].join(',');

let chapterCache = new WeakMap<EpubChapter, { bookKey: string; snapshot: ManuscriptChapterSnapshot }>();

function sortedChapters(book: EpubBook): EpubChapter[] {
  return [...(book.chapters || [])].sort((left, right) => left.order - right.order);
}

export function createAssistantBookKey(book: EpubBook): string {
  const identity = [
    book.metadata?.identifier || '',
    book.metadata?.title || '',
    book.originalFileName || '',
    ...sortedChapters(book).map(chapter => `${chapter.id}:${chapter.order}`),
  ].join('|');
  return `book-${hashText(identity)}`;
}

export function getLeafBlocks(body: HTMLElement): HTMLElement[] {
  const candidates = Array.from(body.querySelectorAll<HTMLElement>(BLOCK_SELECTOR));
  const leaves = candidates.filter(element => !element.querySelector(BLOCK_SELECTOR));
  return leaves.length > 0 ? leaves : [body];
}

function extractChapter(chapter: EpubChapter, bookKey: string): ManuscriptChapterSnapshot {
  const parsed = new DOMParser().parseFromString(chapter.content || '', 'text/html');
  parsed.querySelectorAll('script, style, head, noscript, template').forEach(element => element.remove());
  const body = parsed.body || parsed.documentElement;
  const elements = getLeafBlocks(body);
  const blocks: ManuscriptBlock[] = [];
  let cursor = 0;

  elements.forEach(element => {
    const text = normalizeWhitespace(element.textContent || '');
    if (!text) return;

    const blockIndex = blocks.length;
    const startOffset = cursor;
    const endOffset = startOffset + text.length;
    cursor = endOffset + 1;

    blocks.push({
      id: `block-${hashText(`${bookKey}|${chapter.id}|${blockIndex}|${startOffset}|${text}`)}`,
      bookKey,
      chapterId: chapter.id,
      chapterOrder: chapter.order,
      blockIndex,
      startOffset,
      endOffset,
      text,
      tagName: element.tagName.toLocaleLowerCase(),
      source: {
        sourceType: 'manuscript',
        bookKey,
        quote: text,
        label: chapter.title,
        chapterId: chapter.id,
        chapterOrder: chapter.order,
        blockIndex,
        startOffset,
        endOffset,
      },
    });
  });

  const text = blocks.map(block => block.text).join('\n');
  return {
    id: chapter.id,
    order: chapter.order,
    title: chapter.title,
    text,
    textHash: hashText(text),
    blocks,
  };
}

export function createManuscriptSnapshot(book: EpubBook): ManuscriptSnapshot {
  const bookKey = createAssistantBookKey(book);
  const chapters = sortedChapters(book).map(chapter => {
    const cached = chapterCache.get(chapter);
    if (cached?.bookKey === bookKey) return cached.snapshot;

    const snapshot = extractChapter(chapter, bookKey);
    chapterCache.set(chapter, { bookKey, snapshot });
    return snapshot;
  });

  return {
    bookKey,
    fingerprint: hashText(chapters.map(chapter => `${chapter.id}:${chapter.order}:${chapter.textHash}`).join('|')),
    chapters,
    blocks: chapters.flatMap(chapter => chapter.blocks),
  };
}

export function clearManuscriptSnapshotCache(): void {
  chapterCache = new WeakMap();
}

export function findPhraseOffset(text: string, phrase: string, fromIndex = 0): number {
  const normalizedPhrase = normalizeWhitespace(phrase).toLocaleLowerCase();
  const normalizedText = text.toLocaleLowerCase();
  if (!normalizedPhrase) return -1;

  let offset = normalizedText.indexOf(normalizedPhrase, Math.max(0, fromIndex));
  while (offset >= 0) {
    const before = offset > 0 ? normalizedText[offset - 1] : '';
    const after = normalizedText[offset + normalizedPhrase.length] || '';
    const validBefore = !before || !/[\p{L}\p{N}]/u.test(before);
    const validAfter = !after || !/[\p{L}\p{N}]/u.test(after);
    if (validBefore && validAfter) return offset;
    offset = normalizedText.indexOf(normalizedPhrase, offset + 1);
  }

  return -1;
}

export function createManuscriptSource(
  chapter: ManuscriptChapterSnapshot,
  bookKey: string,
  startOffset: number,
  endOffset: number,
  blockIndex = 0
): SourceRef {
  const safeStart = Math.max(0, Math.min(startOffset, chapter.text.length));
  const safeEnd = Math.max(safeStart, Math.min(endOffset, chapter.text.length));
  return {
    sourceType: 'manuscript',
    bookKey,
    quote: chapter.text.slice(safeStart, safeEnd) || chapter.text.slice(0, 280),
    label: chapter.title,
    chapterId: chapter.id,
    chapterOrder: chapter.order,
    blockIndex,
    startOffset: safeStart,
    endOffset: safeEnd,
  };
}

export function findFirstMention(
  snapshot: ManuscriptSnapshot,
  phrases: string[]
): { chapter: ManuscriptChapterSnapshot; offset: number; phrase: string } | null {
  const uniquePhrases = [...new Set(phrases.map(normalizeWhitespace).filter(Boolean))];

  for (const chapter of snapshot.chapters) {
    for (const phrase of uniquePhrases) {
      const offset = findPhraseOffset(chapter.text, phrase);
      if (offset >= 0) return { chapter, offset, phrase };
    }
  }

  return null;
}
