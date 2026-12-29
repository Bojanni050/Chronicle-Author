import type { ManuscriptChapterSnapshot, SourceRef } from '../../types/assistant';
import { getLeafBlocks } from './manuscriptSnapshotService';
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

let activeOverlays: HTMLElement[] = [];
let overlayTimer: number | null = null;

export function clearAssistantSourceOverlays(): void {
  if (overlayTimer !== null) {
    window.clearTimeout(overlayTimer);
    overlayTimer = null;
  }
  activeOverlays.forEach(overlay => overlay.remove());
  activeOverlays = [];
}

function createNormalizedTextMap(element: HTMLElement): NormalizedTextMap {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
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

function createRange(map: NormalizedTextMap, start: number, end: number): Range | null {
  if (map.text.length === 0 || map.entries.length === 0) return null;
  const safeStart = Math.max(0, Math.min(start, map.text.length - 1));
  const safeEnd = Math.max(safeStart + 1, Math.min(end, map.text.length));
  const startEntry = map.entries[safeStart];
  const endEntry = map.entries[safeEnd - 1];
  if (!startEntry || !endEntry) return null;

  const range = document.createRange();
  try {
    range.setStart(startEntry.node, startEntry.start);
    range.setEnd(endEntry.node, endEntry.end);
    return range;
  } catch {
    return null;
  }
}

function showRangeOverlay(range: Range): void {
  clearAssistantSourceOverlays();
  const rectangles = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
  activeOverlays = rectangles.map(rect => {
    const overlay = document.createElement('div');
    overlay.className = 'assistant-source-range-overlay';
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    document.body.appendChild(overlay);
    return overlay;
  });

  overlayTimer = window.setTimeout(clearAssistantSourceOverlays, 1800);
}

export function highlightManuscriptSource(
  container: HTMLElement | null,
  source: SourceRef,
  chapter?: ManuscriptChapterSnapshot
): boolean {
  if (!container || source.sourceType !== 'manuscript') return false;
  const elements = getLeafBlocks(container).filter(element => normalizeWhitespace(element.textContent || ''));
  if (elements.length === 0) return false;

  const maps = elements.map(element => ({ element, map: createNormalizedTextMap(element) }));
  const preferredIndex = typeof source.blockIndex === 'number' ? source.blockIndex : 0;
  const preferred = maps[preferredIndex] || maps[0];
  const snapshotBlock = chapter?.blocks.find(block => block.blockIndex === preferredIndex)
    || chapter?.blocks.find(block => (
      typeof source.startOffset === 'number'
      && source.startOffset >= block.startOffset
      && source.startOffset <= block.endOffset
    ));
  const quote = normalizeWhitespace(source.quote);
  const needle = quote.slice(0, 80);
  let selected = preferred;
  let start = snapshotBlock && typeof source.startOffset === 'number'
    ? source.startOffset - snapshotBlock.startOffset
    : 0;
  let end = snapshotBlock && typeof source.endOffset === 'number'
    ? source.endOffset - snapshotBlock.startOffset
    : Math.min(selected.map.text.length, Math.max(1, quote.length));

  const preferredMatches = needle.length === 0
    || selected.map.text.slice(Math.max(0, start), Math.max(0, start) + needle.length) === needle;
  if (!preferredMatches && needle) {
    const quoteMatch = maps.find(candidate => candidate.map.text.includes(needle));
    if (quoteMatch) {
      selected = quoteMatch;
      start = selected.map.text.indexOf(needle);
      end = Math.min(selected.map.text.length, start + Math.max(needle.length, quote.length));
    }
  }

  const range = createRange(selected.map, start, end)
    || createRange(selected.map, 0, Math.min(selected.map.text.length, Math.max(1, quote.length || 80)));
  if (!range) return false;

  clearAssistantSourceOverlays();

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  selected.element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  overlayTimer = window.setTimeout(() => showRangeOverlay(range), reduceMotion ? 0 : 350);
  return true;
}
