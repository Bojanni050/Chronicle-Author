import { describe, expect, it } from 'vitest';
import { insertGhostwriterText } from '../ghostwriterInsertService';

function editor(html: string): HTMLElement {
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container);
  return container;
}

describe('ghostwriter editor insertion', () => {
  it('appends safe paragraphs without changing existing content', () => {
    const container = editor('<p>Original paragraph.</p>');
    const result = insertGhostwriterText(container, 'Generated <b>text</b>.', 'append');

    expect(container.querySelector('p')?.textContent).toBe('Original paragraph.');
    expect(container.textContent).toContain('Generated <b>text</b>.');
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelectorAll('p')).toHaveLength(2);
    expect(result.caretRange).not.toBeNull();
    container.remove();
  });

  it('inserts after the current block and preserves a non-collapsed selection', () => {
    const container = editor('<p>Alpha <strong>beta</strong> gamma.</p><p>Next paragraph.</p>');
    const strong = container.querySelector('strong')!;
    const range = document.createRange();
    range.selectNodeContents(strong);
    const selectedText = range.toString();

    insertGhostwriterText(container, 'Generated continuation.', 'cursor', range);

    expect(range.toString()).toBe(selectedText);
    expect(strong.textContent).toBe('beta');
    expect(container.querySelectorAll('p')).toHaveLength(3);
    expect(container.children[1].textContent).toBe('Generated continuation.');
    expect(container.children[2].textContent).toBe('Next paragraph.');
    expect(container.querySelector('p p')).toBeNull();
    container.remove();
  });

  it('does not insert generated blocks inside an existing comment highlight', () => {
    const container = editor('<p><mark data-comment-id="comment-1">Alpha</mark> omega.</p>');
    const mark = container.querySelector('mark')!;
    const range = document.createRange();
    range.selectNodeContents(mark);

    insertGhostwriterText(container, 'Generated after the marked paragraph.', 'cursor', range);

    expect(mark.textContent).toBe('Alpha');
    expect(mark.querySelector('p')).toBeNull();
    expect(container.children[1].textContent).toBe('Generated after the marked paragraph.');
    expect(container.querySelector('p p')).toBeNull();
    container.remove();
  });

  it('falls back to append for a range outside the editor', () => {
    const container = editor('<p>Original.</p>');
    const outside = editor('<p>Outside.</p>');
    const range = document.createRange();
    range.selectNodeContents(outside);

    insertGhostwriterText(container, 'Generated.', 'cursor', range);

    expect(container.children[1].textContent).toBe('Generated.');
    container.remove();
    outside.remove();
  });
});
