import type { GhostwriterInsertMode } from '../../types/assistant';
import { createGhostwriterHtml } from './ghostwriterService';

export interface GhostwriterInsertResult {
  html: string;
  caretRange: Range | null;
}

function validEditorRange(container: HTMLElement, range: Range | null | undefined): range is Range {
  if (!range) return false;
  try {
    return container.contains(range.commonAncestorContainer);
  } catch {
    return false;
  }
}

const BLOCK_SELECTOR = 'p, div, h1, h2, h3, h4, h5, h6, li, blockquote, pre, tr';

function insertionBlock(container: HTMLElement, node: Node): Node | null {
  const element = node.nodeType === 1 ? node as HTMLElement : node.parentElement;
  const block = element?.closest(BLOCK_SELECTOR);
  if (block && container.contains(block)) return block;

  let current = node;
  while (current.parentNode && current.parentNode !== container) current = current.parentNode;
  return current.parentNode === container ? current : null;
}

/**
 * Insert plain generated text into an editor DOM without replacing a selection.
 * The returned HTML still goes through Chronicle's normal chapter-update path.
 */
export function insertGhostwriterText(
  container: HTMLElement,
  text: string,
  mode: GhostwriterInsertMode,
  selectedRange?: Range | null
): GhostwriterInsertResult {
  const document = container.ownerDocument;
  const template = document.createElement('template');
  template.innerHTML = createGhostwriterHtml(text);
  const fragment = template.content;
  if (!fragment.firstChild) return { html: container.innerHTML, caretRange: null };

  const range = document.createRange();
  if (mode === 'cursor' && validEditorRange(container, selectedRange)) {
    try {
      range.setStart(selectedRange.startContainer, selectedRange.startOffset);
      range.setEnd(selectedRange.endContainer, selectedRange.endOffset);
      // Insert after a non-collapsed selection rather than deleting the author's text.
      range.collapse(false);
      const block = insertionBlock(container, range.startContainer);
      if (block) {
        // Block-level generated paragraphs must not be nested inside the
        // current paragraph or inside an existing comment highlight.
        range.setStartAfter(block);
        range.collapse(true);
      } else {
        range.selectNodeContents(container);
        range.collapse(false);
      }
    } catch {
      range.selectNodeContents(container);
      range.collapse(false);
    }
  } else {
    range.selectNodeContents(container);
    range.collapse(false);
  }

  const lastNode = fragment.lastChild;
  range.insertNode(fragment);

  let caretRange: Range | null = null;
  if (lastNode) {
    try {
      caretRange = document.createRange();
      caretRange.setStartAfter(lastNode);
      caretRange.collapse(true);
    } catch {
      caretRange = null;
    }
  }

  return { html: container.innerHTML, caretRange };
}
