import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearManuscriptSnapshotCache,
  createManuscriptSnapshot,
  findPhraseOffset,
} from '../manuscriptSnapshotService';
import { createTestBook } from './fixtures';

describe('manuscriptSnapshotService', () => {
  beforeEach(() => clearManuscriptSnapshotCache());

  it('extracts normalized blocks with exact chapter offsets and quotes', () => {
    const snapshot = createManuscriptSnapshot(createTestBook());
    expect(snapshot.chapters).toHaveLength(3);

    snapshot.chapters.forEach(chapter => {
      expect(chapter.blocks.length).toBeGreaterThan(0);
      chapter.blocks.forEach(block => {
        expect(chapter.text.slice(block.startOffset, block.endOffset)).toBe(block.text);
        expect(block.source.quote).toBe(block.text);
        expect(block.source.chapterId).toBe(chapter.id);
      });
    });
  });

  it('keeps a stable book key and reuses unchanged chapter snapshots after an edit', () => {
    const book = createTestBook();
    const first = createManuscriptSnapshot(book);
    const changedChapter = {
      ...book.chapters[0],
      content: `${book.chapters[0].content}<p>A new paragraph.</p>`,
    };
    const changedBook = {
      ...book,
      chapters: [changedChapter, ...book.chapters.slice(1)],
    };
    const second = createManuscriptSnapshot(changedBook);

    expect(second.bookKey).toBe(first.bookKey);
    expect(second.fingerprint).not.toBe(first.fingerprint);
    expect(second.chapters[0]).not.toBe(first.chapters[0]);
    expect(second.chapters[1]).toBe(first.chapters[1]);
    expect(second.chapters[2]).toBe(first.chapters[2]);
  });

  it('does not invalidate readable text for comment-only HTML changes', () => {
    const book = createTestBook();
    const first = createManuscriptSnapshot(book);
    const commentedChapter = {
      ...book.chapters[0],
      content: book.chapters[0].content.replace(
        'Alice Example',
        'Alice <mark data-comment-id="comment-1">Example</mark>'
      ),
    };
    const second = createManuscriptSnapshot({
      ...book,
      chapters: [commentedChapter, ...book.chapters.slice(1)],
    });

    expect(second.chapters[0].textHash).toBe(first.chapters[0].textHash);
    expect(second.fingerprint).toBe(first.fingerprint);
  });

  it('matches complete phrases rather than substrings inside names', () => {
    expect(findPhraseOffset('Allyson arrived.', 'Ally')).toBe(-1);
    expect(findPhraseOffset('Ally, arrived.', 'Ally')).toBe(0);
    expect(findPhraseOffset('Alice visited Ally.', 'Ally')).toBe(14);
  });
});
