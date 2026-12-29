import type { StoryThreadCommentTarget } from '../../types/assistant';
import {
  DEFAULT_HIGHLIGHT_COLOR,
  getColorBorder,
} from '../epub/commentHighlightService';
import {
  findPhraseOffset,
  getLeafBlocks,
} from './manuscriptSnapshotService';
import { normalizeWhitespace } from './textUtils';

interface TextMapEntry {
  node: Text;
  start: number;
  end: number;
}

interface NormalizedTextMap {
  text: string;
  entries: TextMapEntry[];
}

function createNormalizedTextMap(doc: Document, element: HTMLElement): NormalizedTextMap {
  // NodeFilter.SHOW_TEXT is 4. Using the numeric constant also works in a
  // detached DOM and in the jsdom test environment.
  const walker = doc.createTreeWalker(element, 4);
  const entries: TextMapEntry[] = [];
  let text = '';
  let pendingWhitespace = false;
  let currentNode = walker.nextNode() as Text | null;

  while (currentNode) {
    const value = currentNode.textContent || '';
    for (let index = 0; index < value.length; index += 1) {
      const character = value[index];
      if (/\s/.test(character)) {
        pendingWhitespace = true;
        continue;
      }
      if (pendingWhitespace && text.length > 0) {
        text += ' ';
        entries.push({ node: currentNode, start: index, end: index });
      }
      pendingWhitespace = false;
      text += character;
      entries.push({ node: currentNode, start: index, end: index + 1 });
    }
    currentNode = walker.nextNode() as Text | null;
  }

  return { text, entries };
}

function createRange(doc: Document, map: NormalizedTextMap, start: number, end: number): Range | null {
  if (map.text.length === 0 || map.entries.length === 0) return null;
  const safeStart = Math.max(0, Math.min(start, map.text.length - 1));
  const safeEnd = Math.max(safeStart + 1, Math.min(end, map.text.length));
  const startEntry = map.entries[safeStart];
  const endEntry = map.entries[safeEnd - 1];
  if (!startEntry || !endEntry) return null;

  try {
    const range = doc.createRange();
    range.setStart(startEntry.node, startEntry.start);
    range.setEnd(endEntry.node, endEntry.end);
    return range;
  } catch {
    return null;
  }
}

function wrapRange(doc: Document, range: Range, commentId: string, color: string): boolean {
  const mark = doc.createElement('mark');
  mark.setAttribute('data-comment-id', commentId);
  mark.className = 'author-comment-highlight';
  mark.style.backgroundColor = color;
  mark.style.borderBottom = `2px solid ${getColorBorder(color)}`;
  mark.style.borderRadius = '3px';
  mark.style.padding = '0.08em 0.25em';

  try {
    range.surroundContents(mark);
    return true;
  } catch {
    try {
      const fragment = range.extractContents();
      mark.appendChild(fragment);
      range.insertNode(mark);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Create highlight HTML for an explicit thread-comment action.
 *
 * This function never receives or mutates EpubBook. It works on a detached
 * document, requires an exact normalized quote match, and returns null when
 * the source cannot be located safely. The caller decides whether to pass the
 * result to Chronicle's existing addComment action.
 */
export function createThreadCommentChapterContent(
  chapterContent: string,
  target: StoryThreadCommentTarget,
  commentId: string,
  color: string = DEFAULT_HIGHLIGHT_COLOR
): string | null {
  if (!chapterContent || !target.selectedText.trim() || !commentId) return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(chapterContent, 'text/html');
  doc.querySelectorAll('script, style, head, noscript, template').forEach(element => element.remove());
  const body = doc.body;
  if (!body) return null;

  const existingMark = Array.from(doc.querySelectorAll('mark[data-comment-id]'))
    .some(mark => mark.getAttribute('data-comment-id') === commentId);
  if (existingMark) return null;

  const quote = normalizeWhitespace(target.selectedText);
  const blocks = getLeafBlocks(body);
  const preferredIndex = target.source.blockIndex ?? 0;
  const block = blocks[preferredIndex];
  if (!block) return null;
  const readableTextBefore = normalizeWhitespace(body.textContent || '');
  const map = createNormalizedTextMap(doc, block);
  const start = findPhraseOffset(map.text, quote);
  if (start < 0 || findPhraseOffset(map.text, quote, start + 1) >= 0) return null;
  const range = createRange(doc, map, start, start + quote.length);
  if (!range || !wrapRange(doc, range, commentId, color)) return null;
  if (normalizeWhitespace(body.textContent || '') !== readableTextBefore) return null;
  return body.innerHTML;
}
