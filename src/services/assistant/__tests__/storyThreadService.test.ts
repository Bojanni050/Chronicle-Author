import { describe, expect, it } from 'vitest';
import type { EpubBook } from '../../../types/project';
import { createManuscriptSnapshot } from '../manuscriptSnapshotService';
import {
  createStoryThreadCommentId,
  DEFAULT_ABSENCE_CHAPTER_THRESHOLD,
  runStoryThreadAnalysis,
  STORY_THREAD_RULE_PACK_VERSION,
} from '../storyThreadService';
import { createTestBook, createTestChapter } from './fixtures';

function bookWithChapters(contents: string[], characters = true): EpubBook {
  const book = createTestBook();
  book.chapters = contents.map((content, index) => createTestChapter(
    `chapter-${index + 1}`,
    index,
    `Chapter ${index + 1}`,
    content
  ));
  if (!characters) book.writerData = { ...book.writerData, characters: [] };
  return book;
}

describe('story thread analysis', () => {
  it('reports an explicit promise with exact evidence and a stable comment target', () => {
    const book = bookWithChapters([
      '<p>Alice promised she would return to the castle.</p>',
      '<p>Bob walked through the market.</p>',
      '<p>The castle was quiet.</p>',
    ], false);
    const snapshot = createManuscriptSnapshot(book);
    const bookBefore = JSON.stringify(book);
    const snapshotBefore = JSON.stringify(snapshot);

    const result = runStoryThreadAnalysis(book, snapshot);
    const finding = result.findings.find(item => item.kind === 'open-promise');

    expect(finding).toBeDefined();
    expect(finding?.evidence[0].quote).toContain('Alice promised');
    expect(finding?.evidence[0].chapterId).toBe('chapter-1');
    expect(finding?.commentTarget.chapterId).toBe('chapter-1');
    expect(finding?.commentTarget.selectedText).toContain('return');
    expect(finding?.manuscriptFingerprint).toBe(snapshot.fingerprint);
    expect(finding?.rulePackVersion).toBe(STORY_THREAD_RULE_PACK_VERSION);
    expect(result.manuscriptFingerprint).toBe(snapshot.fingerprint);
    expect(createStoryThreadCommentId(finding!)).toBe(createStoryThreadCommentId(finding!));
    expect(JSON.stringify(book)).toBe(bookBefore);
    expect(JSON.stringify(snapshot)).toBe(snapshotBefore);
    expect(runStoryThreadAnalysis(book, snapshot).findings.map(item => item.id)).toEqual(
      result.findings.map(item => item.id)
    );
  });

  it('suppresses a promise when a later matching payoff is present', () => {
    const book = bookWithChapters([
      '<p>Alice promised she would return to the castle.</p>',
      '<p>Alice finally returned to the castle.</p>',
      '<p>The castle was quiet.</p>',
    ], false);

    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book));
    expect(result.findings.some(item => item.kind === 'open-promise')).toBe(false);
  });

  it('does not mistake a later intention for a completed payoff', () => {
    const book = bookWithChapters([
      '<p>Alice promised she would return to the castle.</p>',
      '<p>Alice was going to return to the castle.</p>',
      '<p>The castle was quiet.</p>',
    ], false);

    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book));
    expect(result.findings.some(item => item.kind === 'open-promise')).toBe(true);
  });

  it('does not report an already-kept promise as a new open promise', () => {
    const book = bookWithChapters([
      '<p>Alice kept her promise to return to the castle.</p>',
      '<p>Bob walked through the market.</p>',
      '<p>The castle was quiet.</p>',
    ], false);

    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book));
    expect(result.findings.some(item => item.kind === 'open-promise')).toBe(false);
  });

  it('does not report ordinary narration or a promise in the final chapter', () => {
    const book = bookWithChapters([
      '<p>Alice walked to the castle.</p>',
      '<p>Bob opened the letter.</p>',
      '<p>Alice promised she would return to the castle.</p>',
    ], false);

    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book));
    expect(result.findings).toEqual([]);
  });

  it('uses the configured consecutive-chapter threshold at its exact boundary', () => {
    const book = bookWithChapters([
      '<p>Alice Example arrived.</p>',
      '<p>The road was empty.</p>',
      '<p>The road was still empty.</p>',
      '<p>The road remained empty.</p>',
      '<p>Alice Example returned.</p>',
    ]);
    book.writerData = {
      ...book.writerData,
      characters: book.writerData?.characters?.slice(0, 1) || [],
    };
    const snapshot = createManuscriptSnapshot(book);

    const atBoundary = runStoryThreadAnalysis(book, snapshot, { absenceChapterThreshold: 3 });
    const belowBoundary = runStoryThreadAnalysis(book, snapshot, { absenceChapterThreshold: 4 });
    const absence = atBoundary.findings.find(item => item.kind === 'character-absence');

    expect(absence).toBeDefined();
    expect(absence?.description).toContain('3 consecutive chapters');
    expect(absence?.evidence.some(source => source.sourceType === 'codex')).toBe(true);
    expect(absence?.evidence.some(source => source.quote.includes('Alice Example arrived'))).toBe(true);
    expect(absence?.evidence.some(source => source.quote.includes('Alice Example returned'))).toBe(true);
    expect(belowBoundary.findings.some(item => item.kind === 'character-absence')).toBe(false);
    expect(DEFAULT_ABSENCE_CHAPTER_THRESHOLD).toBe(3);
  });

  it('does not treat a chapter heading as a narrative character mention', () => {
    const book = bookWithChapters([
      '<h1>Alice Example</h1><p>The road was empty.</p>',
      '<p>The road remained empty.</p>',
      '<p>The castle was empty.</p>',
    ]);
    book.writerData = {
      ...book.writerData,
      characters: book.writerData?.characters?.slice(0, 1) || [],
    };

    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book), {
      absenceChapterThreshold: 1,
    });
    expect(result.findings.some(item => item.kind === 'character-absence')).toBe(false);
  });

  it('does not attribute a shared alias to either character', () => {
    const book = bookWithChapters([
      '<p>Ally arrived at the station.</p>',
      '<p>The station was empty.</p>',
      '<p>The station remained empty.</p>',
    ]);
    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book), {
      absenceChapterThreshold: 1,
    });

    expect(result.findings.some(item => item.kind === 'character-absence')).toBe(false);
  });

  it('returns no finding when a character has no unique mention at all', () => {
    const book = bookWithChapters([
      '<p>The station was empty.</p>',
      '<p>The road was empty.</p>',
      '<p>The castle was empty.</p>',
    ]);
    const result = runStoryThreadAnalysis(book, createManuscriptSnapshot(book), {
      absenceChapterThreshold: 1,
    });

    expect(result.findings.some(item => item.kind === 'character-absence')).toBe(false);
  });
});
