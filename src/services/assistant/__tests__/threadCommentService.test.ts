import { describe, expect, it } from 'vitest';
import type { StoryThreadCommentTarget } from '../../../types/assistant';
import { createThreadCommentChapterContent } from '../threadCommentService';
import { normalizeWhitespace } from '../textUtils';

function target(quote: string, blockIndex = 1): StoryThreadCommentTarget {
  return {
    chapterId: 'chapter-1',
    selectedText: quote,
    suggestedComment: 'Review this passage.',
    source: {
      sourceType: 'manuscript',
      bookKey: 'book-test',
      quote,
      chapterId: 'chapter-1',
      blockIndex,
    },
  };
}

describe('thread comment highlight creation', () => {
  it('wraps an exact quote across inline markup without changing readable text', () => {
    const html = '<h1>Arrival</h1><p>Alice <strong>Example</strong> arrived at Central Station.</p>';
    const quote = 'Alice Example arrived at Central Station.';
    const result = createThreadCommentChapterContent(html, target(quote), 'assistant-thread-test');

    expect(result).not.toBeNull();
    const doc = new DOMParser().parseFromString(result || '', 'text/html');
    const mark = doc.querySelector('mark[data-comment-id="assistant-thread-test"]');
    expect(mark).not.toBeNull();
    expect(normalizeWhitespace(mark?.textContent || '')).toBe(quote);
    const originalDoc = new DOMParser().parseFromString(html, 'text/html');
    expect(normalizeWhitespace(doc.body.textContent || '')).toBe(
      normalizeWhitespace(originalDoc.body.textContent || '')
    );
    expect(doc.querySelector('strong')?.textContent).toBe('Example');
  });

  it('returns null instead of guessing when the quote is absent', () => {
    const html = '<p>Alice arrived.</p>';
    const result = createThreadCommentChapterContent(
      html,
      target('Alice never arrived.', 0),
      'assistant-thread-missing'
    );
    expect(result).toBeNull();
  });

  it('returns null for an ambiguous repeated quote instead of choosing a passage', () => {
    const result = createThreadCommentChapterContent(
      '<p>Alice arrived. Alice left.</p>',
      target('Alice', 0),
      'assistant-thread-ambiguous'
    );
    expect(result).toBeNull();
  });

  it('does not create a second mark for the same deterministic comment ID', () => {
    const html = '<p><mark data-comment-id="assistant-thread-test">Alice</mark> arrived.</p>';
    const result = createThreadCommentChapterContent(
      html,
      target('Alice', 0),
      'assistant-thread-test'
    );
    expect(result).toBeNull();
  });
});
