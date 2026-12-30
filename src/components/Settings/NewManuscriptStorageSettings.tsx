import React, { useEffect, useMemo, useState } from 'react';
import { FolderOpen, RotateCcw, Save } from 'lucide-react';
import { useTranslation } from '../../i18n/I18nContext';
import { isTauri, getDefaultManuscriptDirectory, pickManuscriptDirectory } from '../../services/native/tauriFs';
import {
  DEFAULT_CHRONICLE_SETTINGS,
  DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN,
  loadAllSettings,
  saveSettings,
} from '../../services/storage/indexedDbSettings';
import {
  createManuscriptFilename,
  isAbsoluteManuscriptDirectory,
} from '../../services/storage/newManuscriptStorage';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const NewManuscriptStorageSettings: React.FC = () => {
  const { t } = useTranslation();
  const desktop = isTauri();
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [directory, setDirectory] = useState('');
  const [defaultDirectory, setDefaultDirectory] = useState('');
  const [pattern, setPattern] = useState(DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const settings = await loadAllSettings();
        if (cancelled) return;
        setEnabled(settings.autoSaveNewManuscripts ?? DEFAULT_CHRONICLE_SETTINGS.autoSaveNewManuscripts);
        setDirectory(settings.newManuscriptDirectory || '');
        setPattern(settings.newManuscriptFilenamePattern || DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN);
        if (desktop) {
          try {
            const nativeDefault = await getDefaultManuscriptDirectory();
            if (!cancelled) setDefaultDirectory(nativeDefault);
          } catch (err) {
            console.warn('[Chronicle] Could not resolve default manuscript directory:', err);
          }
        }
      } catch (err) {
        console.error('[Chronicle] Could not load new-manuscript settings:', err);
      } finally {
        if (!cancelled) setReady(true);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [desktop]);

  const preview = useMemo(
    () => createManuscriptFilename('My Novel', pattern, new Date(), 'a1b2c3d4e5f6'),
    [pattern]
  );

  const persist = async (updates: Parameters<typeof saveSettings>[0]) => {
    try {
      await saveSettings(updates);
      setError('');
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    }
  };

  const commitDirectory = async () => {
    const next = directory.trim();
    if (next && !isAbsoluteManuscriptDirectory(next)) {
      setError(t('settings.newManuscriptDirectoryInvalid'));
      return;
    }
    setDirectory(next);
    await persist({ newManuscriptDirectory: next });
  };

  const commitPattern = async () => {
    const next = pattern.trim() || DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN;
    setPattern(next);
    await persist({ newManuscriptFilenamePattern: next });
  };

  const toggleEnabled = async (checked: boolean) => {
    if (checked && directory.trim() && !isAbsoluteManuscriptDirectory(directory)) {
      setError(t('settings.newManuscriptDirectoryInvalid'));
      return;
    }
    setEnabled(checked);
    await persist({ autoSaveNewManuscripts: checked });
  };

  const browse = async () => {
    try {
      const picked = await pickManuscriptDirectory();
      if (picked) {
        setDirectory(picked);
        await persist({ newManuscriptDirectory: picked });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const reset = async () => {
    setDirectory('');
    setPattern(DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN);
    await persist({
      newManuscriptDirectory: '',
      newManuscriptFilenamePattern: DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN,
    });
  };

  return (
    <div
      data-testid="new-manuscript-storage-settings"
      style={{
        padding: '0.9rem 1rem',
        borderRadius: '10px',
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.8rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Save size={15} style={{ color: 'var(--accent-primary)' }} />
            <span>{t('settings.autoSaveNewManuscriptsTitle')}</span>
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.45 }}>
            {t('settings.autoSaveNewManuscriptsDesc')}
          </div>
        </div>
        {desktop && (
          <input
            type="checkbox"
            aria-label={t('settings.autoSaveNewManuscriptsTitle')}
            checked={enabled}
            disabled={!ready}
            onChange={event => void toggleEnabled(event.target.checked)}
            style={{ width: '18px', height: '18px', accentColor: 'var(--accent-primary)', cursor: 'pointer', flexShrink: 0 }}
          />
        )}
      </div>

      {!desktop ? (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', padding: '0.65rem 0.75rem', borderRadius: '8px', backgroundColor: 'var(--bg-input)' }}>
          {t('settings.autoSaveNewManuscriptsWeb')}
        </div>
      ) : (
        <>
          <div className="form-group" style={{ margin: 0 }}>
            <label htmlFor="new-manuscript-directory" className="form-label" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              {t('settings.newManuscriptDirectory')}
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.3rem' }}>
              <input
                id="new-manuscript-directory"
                type="text"
                className="form-input"
                value={directory}
                disabled={!ready}
                placeholder={defaultDirectory || 'Documents/Chronicle'}
                spellCheck={false}
                autoCapitalize="off"
                onChange={event => { setDirectory(event.target.value); setError(''); }}
                onBlur={() => void commitDirectory()}
                onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                style={{ flex: 1, minWidth: 0, fontSize: '0.8rem' }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!ready}
                onClick={() => void browse()}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}
              >
                <FolderOpen size={14} />
                {t('settings.browseFolder')}
              </button>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
              {t('settings.newManuscriptDirectoryDesc')}
            </div>
            {defaultDirectory && !directory && (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem', overflowWrap: 'anywhere' }}>
                {t('settings.newManuscriptDirectoryDefault', { path: defaultDirectory })}
              </div>
            )}
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label htmlFor="new-manuscript-pattern" className="form-label" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              {t('settings.newManuscriptFilenamePattern')}
            </label>
            <input
              id="new-manuscript-pattern"
              type="text"
              className="form-input"
              value={pattern}
              disabled={!ready}
              maxLength={80}
              spellCheck={false}
              autoCapitalize="off"
              onChange={event => { setPattern(event.target.value); setError(''); }}
              onBlur={() => void commitPattern()}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              style={{ marginTop: '0.3rem', fontSize: '0.8rem', fontFamily: 'monospace' }}
            />
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.3rem', lineHeight: 1.45 }}>
              {t('settings.newManuscriptFilenamePatternDesc')}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.35rem', overflowWrap: 'anywhere' }}>
              {t('settings.newManuscriptFilenamePreview', { filename: preview })}
            </div>
          </div>

          <div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!ready}
              onClick={() => void reset()}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <RotateCcw size={13} />
              {t('settings.newManuscriptSettingsReset')}
            </button>
          </div>
        </>
      )}

      {error && (
        <div role="alert" style={{ fontSize: '0.75rem', color: 'var(--danger, #dc2626)', lineHeight: 1.45 }}>
          {error}
        </div>
      )}
    </div>
  );
};
