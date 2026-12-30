import { describe, expect, it } from 'vitest';
import {
  UNIQUE_MANUSCRIPT_PATH_ERROR,
  INVALID_MANUSCRIPT_DIRECTORY_ERROR,
  createManuscriptFilename,
  generateUniqueManuscriptPath,
  isAbsoluteManuscriptDirectory,
  joinManuscriptPath,
  resolveConfiguredManuscriptDirectory,
} from '../newManuscriptStorage';

const now = new Date(2026, 0, 2, 3, 4);

describe('new manuscript filename generation', () => {
  it('expands all supported tokens', () => {
    expect(
      createManuscriptFilename('My Novel', '{title}-{date}-{time}-{unique}', now, 'abc123')
    ).toBe('My-Novel-2026-01-02-03-04-abc123.chronicle');
  });

  it('adds uniqueness when the pattern omits it and appends the extension once', () => {
    const filename = createManuscriptFilename('My Novel', '{title}.chronicle', now, 'abc123');
    expect(filename).toBe('My-Novel-abc123.chronicle');
    expect(filename.match(/\.chronicle/gi)).toHaveLength(1);
  });

  it('uses a fallback for an empty pattern and sanitizes reserved Windows names', () => {
    expect(createManuscriptFilename('', '', now, 'abc123')).toBe('manuscript-2026-01-02-03-04-abc123.chronicle');
    expect(createManuscriptFilename('CON', '{title}.{unique}', now, 'abc123')).toBe('_CON.abc123.chronicle');
  });

  it('cannot escape the target directory through titles or patterns', () => {
    const filename = createManuscriptFilename(
      '../../My\\Novel',
      '../{title}\\..\\{unique}',
      now,
      'a/b'
    );
    expect(filename).not.toMatch(/[\\/]/);
    expect(filename).not.toContain('..');
    expect(filename.startsWith('.')).toBe(false);
    const path = joinManuscriptPath('C:\\Manuscripts', filename);
    expect(path.startsWith('C:\\Manuscripts\\')).toBe(true);
    expect(path.slice('C:\\Manuscripts\\'.length)).not.toMatch(/[\\/]/);
  });
});

describe('new manuscript directories', () => {
  it('accepts absolute Windows, UNC, and POSIX paths only', () => {
    expect(isAbsoluteManuscriptDirectory('C:\\Manuscripts')).toBe(true);
    expect(isAbsoluteManuscriptDirectory('C:/Manuscripts')).toBe(true);
    expect(isAbsoluteManuscriptDirectory('\\\\server\\share\\Manuscripts')).toBe(true);
    expect(isAbsoluteManuscriptDirectory('/home/me/Manuscripts')).toBe(true);
    expect(isAbsoluteManuscriptDirectory('Documents\\Chronicle')).toBe(false);
    expect(isAbsoluteManuscriptDirectory('C:Manuscripts')).toBe(false);
    expect(isAbsoluteManuscriptDirectory('')).toBe(false);
  });

  it('uses the native default only when no custom directory is configured', () => {
    expect(resolveConfiguredManuscriptDirectory('', 'C:\\Users\\me\\Documents\\Chronicle'))
      .toBe('C:\\Users\\me\\Documents\\Chronicle');
    expect(resolveConfiguredManuscriptDirectory('D:\\Books', 'C:\\Users\\me\\Documents\\Chronicle'))
      .toBe('D:\\Books');
    expect(() => resolveConfiguredManuscriptDirectory('relative\\Books', 'C:\\Books'))
      .toThrow(INVALID_MANUSCRIPT_DIRECTORY_ERROR);
  });

  it('joins root and trailing-separator paths without duplicate separators', () => {
    expect(joinManuscriptPath('C:\\', 'book.chronicle')).toBe('C:\\book.chronicle');
    expect(joinManuscriptPath('C:\\Books\\', 'book.chronicle')).toBe('C:\\Books\\book.chronicle');
    expect(joinManuscriptPath('/', 'book.chronicle')).toBe('/book.chronicle');
    expect(joinManuscriptPath('/home/me/Books/', 'book.chronicle')).toBe('/home/me/Books/book.chronicle');
  });
});

describe('unique manuscript paths', () => {
  it('skips an existing path instead of selecting it for overwrite', async () => {
    const firstFilename = createManuscriptFilename('Same Title', '{title}-{unique}', now, 'first');
    const firstPath = joinManuscriptPath('C:\\Books', firstFilename);
    const existing = new Set([firstPath]);
    const suffixes = ['first', 'second'];

    const result = await generateUniqueManuscriptPath({
      title: 'Same Title',
      directory: 'C:\\Books',
      filenamePattern: '{title}-{unique}',
      now,
      uniqueFactory: () => suffixes.shift() || 'third',
      fileExists: async path => existing.has(path),
    });

    expect(result.path).not.toBe(firstPath);
    expect(result.filename).toBe('Same-Title-second.chronicle');
    expect(existing.has(result.path)).toBe(false);
  });

  it('produces different files for two manuscripts with the same title', async () => {
    const writtenPaths = new Set<string>();
    let suffix = 0;
    const options = {
      title: 'Same Title',
      directory: 'C:\\Books',
      filenamePattern: '{title}-{date}-{unique}',
      now,
      uniqueFactory: () => `id${++suffix}`,
      fileExists: async (path: string) => writtenPaths.has(path),
    };

    const first = await generateUniqueManuscriptPath(options);
    writtenPaths.add(first.path);
    const second = await generateUniqueManuscriptPath(options);

    expect(first.path).not.toBe(second.path);
    expect(writtenPaths.has(second.path)).toBe(false);
  });

  it('fails closed when no unique path can be allocated', async () => {
    await expect(generateUniqueManuscriptPath({
      title: 'Same Title',
      directory: 'C:\\Books',
      now,
      uniqueFactory: () => 'repeat',
      fileExists: async () => true,
      maxAttempts: 3,
    })).rejects.toThrow(UNIQUE_MANUSCRIPT_PATH_ERROR);
  });
});
