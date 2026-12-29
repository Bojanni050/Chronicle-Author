import { describe, expect, it } from 'vitest';
import { createManuscriptSnapshot } from '../manuscriptSnapshotService';
import { runStoryCheck } from '../storyCheckService';
import { createCodexSuggestions } from '../codexSuggestionService';
import { createTestBook } from './fixtures';

describe('Story Check', () => {
  it('finds the fixture attribute, alias and timeline issues with supporting evidence', () => {
    const book = createTestBook();
    const issues = runStoryCheck(book, createManuscriptSnapshot(book));
    const ruleIds = new Set(issues.map(issue => issue.ruleId));

    expect(ruleIds.has('attribute-conflict')).toBe(true);
    expect(ruleIds.has('alias-collision')).toBe(true);
    expect(ruleIds.has('timeline-overlap')).toBe(true);
    issues.forEach(issue => {
      expect(issue.evidence.length).toBeGreaterThan(0);
      expect(issue.evidence.every(source => source.quote.trim().length > 0)).toBe(true);
      expect(issue.rulePackVersion).toBe('1.0.0');
    });

    const attributeIssue = issues.find(issue => issue.ruleId === 'attribute-conflict');
    expect(attributeIssue?.evidence.some(source => source.quote.includes('blue eyes'))).toBe(true);
    expect(attributeIssue?.evidence.some(source => source.quote.includes('green eyes'))).toBe(true);
    expect(issues.find(issue => issue.ruleId === 'timeline-overlap')?.confidence).toBe('low');
  });

  it('does not report an eye-color conflict when codex and manuscript agree', () => {
    const book = createTestBook();
    book.chapters[0] = {
      ...book.chapters[0],
      content: book.chapters[0].content.replace('green eyes', 'blue eyes'),
    };
    const issues = runStoryCheck(book, createManuscriptSnapshot(book));
    expect(issues.some(issue => issue.ruleId === 'attribute-conflict')).toBe(false);
  });
});

describe('codex suggestions', () => {
  it('creates extractive alias, entity, location and event candidates with unique IDs', () => {
    const book = createTestBook();
    const suggestions = createCodexSuggestions(book, createManuscriptSnapshot(book));

    expect(suggestions.some(item => item.kind === 'alias' && item.alias === 'Bobby')).toBe(true);
    expect(suggestions.some(item => item.kind === 'character' && item.name === 'Unknown Person')).toBe(true);
    expect(suggestions.some(item => item.kind === 'location' && item.name === 'Black Castle')).toBe(true);
    expect(suggestions.some(item => item.kind === 'timeline-event' && item.title.includes('The next morning'))).toBe(true);
    expect(new Set(suggestions.map(item => item.id)).size).toBe(suggestions.length);
    suggestions.forEach(suggestion => {
      expect(suggestion.evidence.quote.trim().length).toBeGreaterThan(0);
      expect(suggestion.evidence.sourceType).toBe('manuscript');
    });
  });
});
