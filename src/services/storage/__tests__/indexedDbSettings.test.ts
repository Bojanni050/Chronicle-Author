import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChronicleSettings } from '../indexedDbSettings';

type MockRequest = {
  result?: unknown;
  error?: unknown;
  onsuccess: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  onupgradeneeded: ((event?: unknown) => void) | null;
};

const originalIndexedDb = Object.getOwnPropertyDescriptor(window, 'indexedDB');
const originalLocalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');

beforeEach(() => {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: key => values.get(key) ?? null,
    key: index => [...values.keys()][index] ?? null,
    removeItem: key => { values.delete(key); },
    setItem: (key, value) => { values.set(key, String(value)); },
  };
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
});

function installIndexedDbWithSettings(stored: Partial<ChronicleSettings>): void {
  const openRequest: MockRequest = { onsuccess: null, onerror: null, onupgradeneeded: null };
  const getRequest: MockRequest = { result: stored, onsuccess: null, onerror: null, onupgradeneeded: null };
  const database = {
    objectStoreNames: { contains: () => true },
    transaction: () => ({
      objectStore: () => ({
        get: () => {
          queueMicrotask(() => getRequest.onsuccess?.());
          return getRequest;
        },
      }),
    }),
  };

  Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    value: {
      open: () => {
        queueMicrotask(() => openRequest.onsuccess?.({ target: { result: database } }));
        return openRequest;
      },
    },
  });
}

afterEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  if (originalIndexedDb) {
    Object.defineProperty(window, 'indexedDB', originalIndexedDb);
  } else {
    Reflect.deleteProperty(window, 'indexedDB');
  }
  if (originalLocalStorage) {
    Object.defineProperty(window, 'localStorage', originalLocalStorage);
  } else {
    Reflect.deleteProperty(window, 'localStorage');
  }
});

describe('Chronicle settings migration', () => {
  it('adds new-manuscript defaults to older stored settings without resetting existing preferences', async () => {
    vi.resetModules();
    window.localStorage.setItem('epub_editor_app_settings_v1', JSON.stringify({ autoSaveInterval: 30 }));
    const settingsModule = await import('../indexedDbSettings');
    const oldStored: Partial<ChronicleSettings> = {
      ...settingsModule.DEFAULT_CHRONICLE_SETTINGS,
      autoSaveEnabled: false,
      autoSaveInterval: 30,
      language: 'ro',
    };
    delete oldStored.autoSaveNewManuscripts;
    delete oldStored.newManuscriptDirectory;
    delete oldStored.newManuscriptFilenamePattern;
    installIndexedDbWithSettings(oldStored);

    const settings = await settingsModule.loadAllSettings();

    expect(settings.autoSaveEnabled).toBe(false);
    expect(settings.autoSaveInterval).toBe(30);
    expect(settings.language).toBe('ro');
    expect(settings.autoSaveNewManuscripts).toBe(settingsModule.DEFAULT_CHRONICLE_SETTINGS.autoSaveNewManuscripts);
    expect(settings.newManuscriptDirectory).toBe('');
    expect(settings.newManuscriptFilenamePattern).toBe(settingsModule.DEFAULT_CHRONICLE_SETTINGS.newManuscriptFilenamePattern);
  });
});
