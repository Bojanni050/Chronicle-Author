import type { EpubBook, EpubChapter } from '../../../types/project';

export function createTestChapter(
  id: string,
  order: number,
  title: string,
  content: string
): EpubChapter {
  return {
    id,
    href: `${id}.xhtml`,
    fullPath: `OEBPS/${id}.xhtml`,
    title,
    content,
    originalXhtml: content,
    order,
    wordCount: content.split(/\s+/).filter(Boolean).length,
  };
}

export function createTestBook(): EpubBook {
  return {
    version: '3.0',
    opfPath: 'OEBPS/content.opf',
    opfDir: 'OEBPS',
    metadata: {
      title: 'The Test Manuscript',
      creator: 'Test Author',
      language: 'en',
      identifier: 'test-manuscript-identifier',
      publisher: '',
      pubdate: '2026-01-01',
      rights: '',
      description: '',
      subjects: [],
    },
    manifest: {},
    spine: [],
    chapters: [
      createTestChapter(
        'chapter-1',
        0,
        'Arrival',
        '<h1>Arrival</h1><p>Alice Example arrived at Central Station. The letter was under the bench.</p><p>Alice has green eyes in this scene.</p>'
      ),
      createTestChapter(
        'chapter-2',
        1,
        'Letters',
        '<p>Ally met Bob Example. The letter was mentioned again.</p><p>Bob Example, known as Bobby, smiled.</p><p>The next morning, Alice left the station.</p>'
      ),
      createTestChapter(
        'chapter-3',
        2,
        'Castle',
        '<p>Unknown Person visited Unknown Person at Black Castle. Black Castle was cold.</p>'
      ),
    ],
    toc: [],
    assets: [],
    rawFiles: new Map<string, Uint8Array>(),
    originalFileName: 'test-manuscript.chronicle',
    writerData: {
      characters: [
        {
          id: 'char-alice',
          name: 'Alice Example',
          role: 'Protagonist',
          aliases: 'Ally',
          appearance: 'Alice has blue eyes.',
          traits: [],
        },
        {
          id: 'char-bob',
          name: 'Bob Example',
          role: 'Supporting',
          aliases: 'Ally',
          appearance: 'Bob has brown eyes.',
          traits: [],
        },
      ],
      locations: [
        {
          id: 'loc-station',
          name: 'Central Station',
          type: 'Exterior',
          aliases: 'Station',
          features: [],
        },
      ],
      timelines: [
        {
          id: 'timeline-main',
          title: 'Main timeline',
          timescale: 'days',
          segments: [
            {
              id: 'segment-day-1',
              name: 'Day 1',
              events: [
                {
                  id: 'event-arrival',
                  title: 'Alice arrives',
                  start: 0,
                  duration: 4,
                  color: '#3b82f6',
                  characters: ['char-alice'],
                },
                {
                  id: 'event-meeting',
                  title: 'Alice meets Bob',
                  start: 2,
                  duration: 2,
                  color: '#10b981',
                  characters: ['char-alice'],
                },
              ],
            },
          ],
        },
      ],
      comments: [],
    },
  };
}
