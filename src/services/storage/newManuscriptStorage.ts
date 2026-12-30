import {
  checkLocalFileExists,
  getDefaultManuscriptDirectory,
} from '../native/tauriFs';
import { DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN } from './indexedDbSettings';

export const INVALID_MANUSCRIPT_DIRECTORY_ERROR = 'INVALID_MANUSCRIPT_DIRECTORY';
export const UNIQUE_MANUSCRIPT_PATH_ERROR = 'UNIQUE_MANUSCRIPT_PATH_EXHAUSTED';

const MAX_FILENAME_BASE_LENGTH = 180;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
let fallbackUniqueCounter = 0;

export interface UniqueManuscriptPath {
  directory: string;
  filename: string;
  path: string;
}

export interface GenerateUniqueManuscriptPathOptions {
  title: string;
  directory: string;
  filenamePattern?: string;
  now?: Date;
  uniqueFactory?: () => string;
  fileExists?: (path: string) => Promise<boolean>;
  maxAttempts?: number;
}

export function isAbsoluteManuscriptDirectory(directory: string): boolean {
  const value = directory.trim();
  return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/');
}

export function resolveConfiguredManuscriptDirectory(
  configuredDirectory: string,
  defaultDirectory: string
): string {
  const directory = (configuredDirectory.trim() || defaultDirectory.trim());
  if (!isAbsoluteManuscriptDirectory(directory)) {
    throw new Error(INVALID_MANUSCRIPT_DIRECTORY_ERROR);
  }
  return directory;
}

export async function resolveNewManuscriptDirectory(configuredDirectory = ''): Promise<string> {
  const configured = configuredDirectory.trim();
  const defaultDirectory = configured ? '' : await getDefaultManuscriptDirectory();
  return resolveConfiguredManuscriptDirectory(configured, defaultDirectory);
}

export function joinManuscriptPath(directory: string, filename: string): string {
  const trimmed = directory.trim();
  const separator = trimmed.includes('\\') ? '\\' : '/';
  const withoutTrailingSeparators = trimmed.replace(/[\\/]+$/, '');
  return `${withoutTrailingSeparators}${separator}${filename}`;
}

function sanitizeUnique(unique: string): string {
  return unique.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'default';
}

function replaceInvalidFilenameCharacters(value: string): string {
  const withoutInvalidCharacters = value.replace(/[<>:"/\\|?*]/g, '-');
  let result = '';
  for (const character of withoutInvalidCharacters) {
    result += character.charCodeAt(0) <= 31 ? '-' : character;
  }
  return result;
}

function sanitizeTitle(title: string): string {
  const sanitized = replaceInvalidFilenameCharacters(title.normalize('NFKC'))
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 50);
  return sanitized || 'manuscript';
}

function sanitizeFilenameBase(value: string): string {
  const sanitized = replaceInvalidFilenameCharacters(value.normalize('NFKC'))
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  const withFallback = sanitized || 'manuscript';
  return WINDOWS_RESERVED_NAME.test(withFallback) ? `_${withFallback}` : withFallback;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function createManuscriptUniqueSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  fallbackUniqueCounter = (fallbackUniqueCounter + 1) % 0xffffffffff;
  return `${Date.now().toString(36)}${fallbackUniqueCounter.toString(36)}`
    .slice(-12)
    .padStart(12, '0');
}

export function createManuscriptFilename(
  title: string,
  filenamePattern: string | undefined,
  now: Date,
  unique: string
): string {
  const safeUnique = sanitizeUnique(unique);
  const pattern = (filenamePattern?.trim() || DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN).slice(0, 80);
  const withoutExtension = pattern.replace(/(?:\.chronicle)+$/i, '');
  const patternWithUnique = withoutExtension.includes('{unique}')
    ? withoutExtension
    : `${withoutExtension}-{unique}`;
  const tokenValues: Record<string, string> = {
    title: sanitizeTitle(title),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}-${pad(now.getMinutes())}`,
    unique: safeUnique,
  };
  const rawFilename = patternWithUnique.replace(/\{[^{}]+\}/g, token => {
    const key = token.slice(1, -1);
    return Object.prototype.hasOwnProperty.call(tokenValues, key) ? tokenValues[key] : '';
  });

  let base = sanitizeFilenameBase(rawFilename);
  if (base.length > MAX_FILENAME_BASE_LENGTH) {
    const preservedSuffix = base.endsWith(safeUnique) ? `-${safeUnique}` : '';
    const prefix = base
      .slice(0, MAX_FILENAME_BASE_LENGTH - preservedSuffix.length)
      .replace(/[.-]+$/g, '');
    base = `${prefix}${preservedSuffix}`;
  }
  return `${base}.chronicle`;
}

export async function generateUniqueManuscriptPath({
  title,
  directory,
  filenamePattern,
  now = new Date(),
  uniqueFactory = createManuscriptUniqueSuffix,
  fileExists = checkLocalFileExists,
  maxAttempts = 25,
}: GenerateUniqueManuscriptPathOptions): Promise<UniqueManuscriptPath> {
  const resolvedDirectory = resolveConfiguredManuscriptDirectory(directory, directory);
  const attemptedFilenames = new Set<string>();

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const filename = createManuscriptFilename(title, filenamePattern, now, uniqueFactory());
    if (attemptedFilenames.has(filename)) continue;
    attemptedFilenames.add(filename);
    const path = joinManuscriptPath(resolvedDirectory, filename);
    if (!(await fileExists(path))) {
      return { directory: resolvedDirectory, filename, path };
    }
  }

  throw new Error(UNIQUE_MANUSCRIPT_PATH_ERROR);
}
