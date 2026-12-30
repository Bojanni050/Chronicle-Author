import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { EpubBook, EpubChapter, WriterProjectData } from '../../../types/project';
import {
  addMusicalAct,
  addMusicalNumber,
  assignMusicalScene,
  createDefaultMusicalData,
} from '../../musical/musicalModel';
import { parseChronicleProject, saveChronicleProject } from '../projectFormat';

function chapter(id: string, order: number): EpubChapter {
  return {
    id,
    href: `Text/${id}.xhtml`,
    fullPath: `OEBPS/Text/${id}.xhtml`,
    title: `Chapter ${id}`,
    content: '<p>Scene text</p>',
    originalXhtml: '<html><body><p>Scene text</p></body></html>',
    order,
    wordCount: 2,
  };
}

function bookWith(writerData?: WriterProjectData): EpubBook {
  const chapters = [chapter('a', 0), chapter('b', 1)];
  return {
    version: '3.0',
    opfPath: 'OEBPS/content.opf',
    opfDir: 'OEBPS/',
    metadata: {
      title: 'Musical Test',
      creator: 'Test Author',
      language: 'en',
      identifier: 'test-identifier',
      publisher: '',
      pubdate: '2026-01-01',
      rights: '',
      description: '',
      subjects: [],
    },
    manifest: Object.fromEntries(chapters.map(item => [item.id, {
      id: item.id,
      href: item.href,
      fullPath: item.fullPath,
      mediaType: 'application/xhtml+xml',
    }])),
    spine: chapters.map(item => ({ idref: item.id })),
    chapters,
    folders: [],
    toc: chapters.map(item => ({
      id: item.id,
      title: item.title,
      href: item.href,
      chapterId: item.id,
      level: 1,
    })),
    assets: [],
    rawFiles: new Map(),
    originalFileName: 'musical-test.epub',
    writerData,
  };
}

function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function roundTrip(book: EpubBook): Promise<{ blob: Blob; parsed: EpubBook }> {
  const blob = await saveChronicleProject(book);
  const buffer = await blobToArrayBuffer(blob);
  const parsed = await parseChronicleProject(new Uint8Array(buffer), 'musical-test.chronicle');
  return { blob, parsed };
}

describe('Chronicle musical persistence', () => {
  it('round-trips acts, chapter scenes, and numbers through writer/musical.json', async () => {
    const book = bookWith();
    const initial = createDefaultMusicalData(book.chapters, 'Act I');
    const withSecondAct = addMusicalAct(initial, 'Act II');
    const secondActId = withSecondAct.acts[1].id;
    const reassigned = assignMusicalScene(withSecondAct, 'b', secondActId);
    book.writerData = { musical: addMusicalNumber(reassigned, 'Opening', 'a') };

    const { blob, parsed } = await roundTrip(book);
    const zip = await JSZip.loadAsync(await blobToArrayBuffer(blob));

    expect(zip.file('writer/musical.json')).not.toBeNull();
    expect(parsed.writerData?.musical).toEqual(book.writerData.musical);
    expect(parsed.chapters.map(item => item.id)).toEqual(['a', 'b']);
  });

  it('keeps old projects without musical data unchanged and writes no musical file', async () => {
    const book = bookWith({
      characters: [{
        id: 'char-1',
        name: 'Existing Character',
        role: 'Protagonist',
        traits: [],
      }],
    });

    const { blob, parsed } = await roundTrip(book);
    const zip = await JSZip.loadAsync(await blobToArrayBuffer(blob));

    expect(zip.file('writer/musical.json')).toBeNull();
    expect(parsed.writerData?.musical).toBeUndefined();
    expect(parsed.writerData?.characters?.[0].name).toBe('Existing Character');
  });

  it('loads a project where musical.json is the only writer-data file', async () => {
    const book = bookWith();
    book.writerData = { musical: createDefaultMusicalData(book.chapters) };
    const { blob } = await roundTrip(book);
    const zip = await JSZip.loadAsync(await blobToArrayBuffer(blob));

    Object.keys(zip.files)
      .filter(path =>
        path.startsWith('writer/') &&
        path.endsWith('.json') &&
        path !== 'writer/musical.json'
      )
      .forEach(path => zip.remove(path));
    expect(zip.file('writer/musical.json')).not.toBeNull();
    const musicalOnlyBuffer = await zip.generateAsync({ type: 'uint8array' });
    const parsed = await parseChronicleProject(musicalOnlyBuffer, 'musical-only.chronicle');

    expect(parsed.writerData?.musical).toEqual(book.writerData.musical);
  });

  it('reconciles stale scene references during the save and parse round-trip', async () => {
    const book = bookWith();
    const initial = createDefaultMusicalData(book.chapters);
    book.writerData = {
      musical: {
        ...addMusicalNumber(initial, 'Orphaned Song', 'a'),
        scenes: [...initial.scenes, { id: 'deleted', actId: initial.acts[0].id }],
        numbers: [{
          id: 'number-orphan',
          title: 'Orphaned Song',
          sceneId: 'deleted',
          order: 0,
        }],
      },
    };

    const { parsed } = await roundTrip(book);
    expect(parsed.writerData?.musical?.scenes.some(scene => scene.id === 'deleted')).toBe(false);
    expect(parsed.writerData?.musical?.numbers[0].sceneId).toBeNull();
    expect(parsed.writerData?.musical?.numbers[0].title).toBe('Orphaned Song');
  });
});
