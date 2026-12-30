import { describe, expect, it } from 'vitest';
import {
  createGhostwriterHtml,
  createGhostwriterMessages,
  createGhostwriterPayloadPreview,
  extractGhostwriterText,
} from '../ghostwriterService';
import { GHOSTWRITER_MAX_CONTEXT_CHARS } from '../ghostwriterConfig';

describe('ghostwriter prompt and output contracts', () => {
  it('creates an exact reviewable payload with instruction and local context', () => {
    const messages = createGhostwriterMessages('Continue quietly', 'Arrival', 'Alice entered the station.', true);
    const preview = createGhostwriterPayloadPreview(messages);

    expect(JSON.parse(preview)).toEqual(messages);
    expect(preview).toContain('Continue quietly');
    expect(preview).toContain('Alice entered the station.');
    expect(preview).toContain('Arrival');
    expect(createGhostwriterPayloadPreview(
      createGhostwriterMessages('Continue quietly', 'Arrival', 'Different context', true)
    )).not.toBe(preview);
  });

  it('can exclude context and bounds long context to the most recent excerpt', () => {
    const withoutContext = createGhostwriterMessages('Write a scene', 'Chapter', 'Secret manuscript', false);
    expect(createGhostwriterPayloadPreview(withoutContext)).not.toContain('Secret manuscript');
    expect(createGhostwriterPayloadPreview(withoutContext)).toContain('not included');

    const longContext = `start-${'x'.repeat(GHOSTWRITER_MAX_CONTEXT_CHARS)}`;
    const messages = createGhostwriterMessages('Continue', 'Chapter', longContext, true);
    const preview = createGhostwriterPayloadPreview(messages);
    expect(preview).toContain('…');
    expect(preview).not.toContain('start-');
  });

  it('extracts chat and string generation results and removes special tokens', () => {
    expect(extractGhostwriterText([{
      generated_text: [
        { role: 'user', content: 'prompt' },
        { role: 'assistant', content: '<|im_start|>assistant\nA quiet road.<|im_end|>' },
      ],
    }])).toBe('A quiet road.');
    expect(extractGhostwriterText([{ generated_text: 'A string response.' }])).toBe('A string response.');
    expect(extractGhostwriterText({ generated_text: { content: 'An object response.' } })).toBe('An object response.');
  });

  it('escapes generated HTML and preserves paragraph breaks as safe editor markup', () => {
    const html = createGhostwriterHtml('First <img src=x onerror=alert(1)> line\nnext line\n\nSecond & final');
    expect(html).toBe('<p>First &lt;img src=x onerror=alert(1)&gt; line<br />next line</p><p>Second &amp; final</p>');
    expect(html).not.toContain('<img');
    expect(createGhostwriterHtml('   ')).toBe('');
  });
});
