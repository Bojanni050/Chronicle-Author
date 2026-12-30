import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FolderOpen, Loader2, Save, X } from 'lucide-react';
import { useEpub } from '../../context/EpubContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useTranslation } from '../../i18n/I18nContext';
import { isTauri, pickManuscriptDirectory } from '../../services/native/tauriFs';
import {
  DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN,
  loadAllSettings,
} from '../../services/storage/indexedDbSettings';
import {
  createManuscriptFilename,
  isAbsoluteManuscriptDirectory,
  resolveNewManuscriptDirectory,
} from '../../services/storage/newManuscriptStorage';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const NewManuscriptModal: React.FC = () => {
  const {
    isNewManuscriptModalOpen,
    closeNewManuscriptDialog,
    createNewBook,
  } = useEpub();
  const { t } = useTranslation();
  const desktop = isTauri();
  const [name, setName] = useState('');
  const [saveImmediately, setSaveImmediately] = useState(false);
  const [locationMode, setLocationMode] = useState<'default' | 'custom'>('default');
  const [defaultDirectory, setDefaultDirectory] = useState('');
  const [customDirectory, setCustomDirectory] = useState('');
  const [filenamePattern, setFilenamePattern] = useState(DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN);
  const [isResolvingDefaults, setIsResolvingDefaults] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleClose = () => {
    if (!isSubmitting) closeNewManuscriptDialog();
  };
  useEscapeKey(handleClose, isNewManuscriptModalOpen);

  useEffect(() => {
    if (!isNewManuscriptModalOpen) return;
    let cancelled = false;
    setName(t('welcome.defaultTitle'));
    setError('');
    setLocationMode('default');
    setCustomDirectory('');
    setDefaultDirectory('');
    setIsSubmitting(false);
    setIsResolvingDefaults(desktop);

    const loadDefaults = async () => {
      try {
        const settings = await loadAllSettings();
        if (cancelled) return;
        setSaveImmediately(desktop && settings.autoSaveNewManuscripts);
        setFilenamePattern(settings.newManuscriptFilenamePattern || DEFAULT_NEW_MANUSCRIPT_FILENAME_PATTERN);
        if (desktop) {
          try {
            const resolved = await resolveNewManuscriptDirectory(settings.newManuscriptDirectory || '');
            if (!cancelled) setDefaultDirectory(resolved);
          } catch (resolveError) {
            console.warn('[Chronicle] Could not resolve default new-manuscript directory:', resolveError);
            if (!cancelled) setError(t('newManuscript.loadError'));
          }
        }
      } catch (loadError) {
        console.error('[Chronicle] Could not load new-manuscript defaults:', loadError);
        if (!cancelled) setError(t('newManuscript.loadError'));
      } finally {
        if (!cancelled) setIsResolvingDefaults(false);
      }
    };
    void loadDefaults();
    return () => { cancelled = true; };
  }, [isNewManuscriptModalOpen, desktop, t]);

  const filenamePreview = useMemo(
    () => createManuscriptFilename(
      name.trim() || t('welcome.defaultTitle'),
      filenamePattern,
      new Date(),
      'a1b2c3d4e5f6'
    ),
    [name, filenamePattern, t]
  );

  if (!isNewManuscriptModalOpen) return null;

  const browseForDirectory = async () => {
    setError('');
    try {
      const picked = await pickManuscriptDirectory();
      if (picked) {
        setCustomDirectory(picked);
        setLocationMode('custom');
      }
    } catch (browseError) {
      setError(getErrorMessage(browseError));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t('newManuscript.nameRequired'));
      return;
    }
    if (desktop && saveImmediately) {
      if (locationMode === 'default' && !defaultDirectory) {
        setError(t('newManuscript.loadError'));
        return;
      }
      if (locationMode === 'custom' && !isAbsoluteManuscriptDirectory(customDirectory)) {
        setError(t('settings.newManuscriptDirectoryInvalid'));
        return;
      }
    }

    setIsSubmitting(true);
    setError('');
    try {
      await createNewBook(trimmedName, undefined, false, {
        saveImmediately: desktop ? saveImmediately : false,
        directory: desktop && saveImmediately && locationMode === 'custom'
          ? customDirectory.trim()
          : undefined,
      });
      setIsSubmitting(false);
      closeNewManuscriptDialog();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
      setIsSubmitting(false);
    }
  };

  const locationDisabled = !saveImmediately || isResolvingDefaults || isSubmitting;

  return (
    <div className="modal-overlay" onClick={handleClose} style={{ zIndex: 360 }}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-manuscript-title"
        aria-describedby="new-manuscript-subtitle"
        data-testid="new-manuscript-dialog"
        onClick={event => event.stopPropagation()}
        style={{
          maxWidth: '580px',
          width: '92%',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'radial-gradient(circle at 0% 0%, var(--accent-primary-glow) 0%, transparent 42%), var(--bg-surface-elevated)',
          border: '1px solid var(--border-medium)',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-glow)',
        }}
      >
        <div className="modal-header" style={{ alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <div style={{ width: 42, height: 42, borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-primary)', backgroundColor: 'var(--accent-primary-glow)', border: '1px solid var(--border-medium)', flexShrink: 0 }}>
              <BookOpen size={21} />
            </div>
            <div>
              <h3 id="new-manuscript-title" className="modal-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                {t('newManuscript.title')}
              </h3>
              <p id="new-manuscript-subtitle" style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {t('newManuscript.subtitle')}
              </p>
            </div>
          </div>
          <button type="button" className="btn-icon btn-sm" onClick={handleClose} disabled={isSubmitting} aria-label={t('common.close')} title={t('common.close')}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={event => void handleSubmit(event)} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label htmlFor="new-manuscript-name" className="form-label" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
              {t('newManuscript.nameLabel')}
            </label>
            <input
              id="new-manuscript-name"
              data-testid="new-manuscript-name"
              type="text"
              className="form-input"
              value={name}
              maxLength={160}
              autoFocus
              onFocus={event => event.currentTarget.select()}
              onChange={event => { setName(event.target.value); setError(''); }}
              placeholder={t('newManuscript.namePlaceholder')}
              disabled={isSubmitting}
              style={{ marginTop: '0.35rem', fontSize: '0.95rem' }}
            />
          </div>

          {desktop ? (
            <>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', padding: '0.8rem', borderRadius: '10px', border: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-surface)', cursor: isResolvingDefaults || isSubmitting ? 'wait' : 'pointer' }}>
                <input
                  type="checkbox"
                  data-testid="new-manuscript-save-immediately"
                  checked={saveImmediately}
                  disabled={isResolvingDefaults || isSubmitting}
                  onChange={event => { setSaveImmediately(event.target.checked); setError(''); }}
                  style={{ width: '17px', height: '17px', marginTop: '2px', accentColor: 'var(--accent-primary)', flexShrink: 0 }}
                />
                <span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    <Save size={14} style={{ color: 'var(--accent-primary)' }} />
                    {t('newManuscript.saveImmediately')}
                  </span>
                  <span style={{ display: 'block', marginTop: '3px', fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {t('newManuscript.saveImmediatelyDesc')}
                  </span>
                </span>
              </label>

              {saveImmediately && (
                <fieldset disabled={locationDisabled} style={{ margin: 0, padding: 0, border: 0, opacity: locationDisabled ? 0.65 : 1 }}>
                  <legend style={{ marginBottom: '0.45rem', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {t('newManuscript.locationLabel')}
                  </legend>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.65rem' }}>
                    <label style={{ padding: '0.75rem', borderRadius: '10px', border: locationMode === 'default' ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)', backgroundColor: locationMode === 'default' ? 'var(--accent-primary-glow)' : 'var(--bg-surface)', cursor: 'pointer' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="radio"
                          name="new-manuscript-location"
                          data-testid="new-manuscript-location-default"
                          checked={locationMode === 'default'}
                          onChange={() => { setLocationMode('default'); setError(''); }}
                          style={{ accentColor: 'var(--accent-primary)' }}
                        />
                        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>{t('newManuscript.defaultLocation')}</span>
                      </span>
                      <span style={{ display: 'block', margin: '0.35rem 0 0 1.35rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('newManuscript.defaultLocationDesc')}</span>
                      <code style={{ display: 'block', margin: '0.45rem 0 0 1.35rem', fontSize: '0.68rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
                        {isResolvingDefaults ? t('common.loading') : defaultDirectory}
                      </code>
                    </label>

                    <label style={{ padding: '0.75rem', borderRadius: '10px', border: locationMode === 'custom' ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)', backgroundColor: locationMode === 'custom' ? 'var(--accent-primary-glow)' : 'var(--bg-surface)', cursor: 'pointer' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="radio"
                          name="new-manuscript-location"
                          data-testid="new-manuscript-location-custom"
                          checked={locationMode === 'custom'}
                          onChange={() => { setLocationMode('custom'); setError(''); }}
                          style={{ accentColor: 'var(--accent-primary)' }}
                        />
                        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>{t('newManuscript.customLocation')}</span>
                      </span>
                      <span style={{ display: 'block', margin: '0.35rem 0 0 1.35rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>{t('newManuscript.customLocationDesc')}</span>
                    </label>
                  </div>
                </fieldset>
              )}

              {saveImmediately && locationMode === 'custom' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="new-manuscript-custom-directory" className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                    {t('newManuscript.customDirectoryLabel')}
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.35rem' }}>
                    <input
                      id="new-manuscript-custom-directory"
                      data-testid="new-manuscript-custom-directory"
                      type="text"
                      className="form-input"
                      value={customDirectory}
                      onChange={event => { setCustomDirectory(event.target.value); setError(''); }}
                      placeholder={defaultDirectory}
                      spellCheck={false}
                      autoCapitalize="off"
                      disabled={locationDisabled}
                      style={{ flex: 1, minWidth: 0, fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      data-testid="new-manuscript-browse"
                      onClick={() => void browseForDirectory()}
                      disabled={locationDisabled}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}
                    >
                      <FolderOpen size={14} />
                      {t('settings.browseFolder')}
                    </button>
                  </div>
                </div>
              )}

              {saveImmediately && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }} data-testid="new-manuscript-filename-preview">
                  {t('newManuscript.filenamePreview', { filename: filenamePreview })}
                </div>
              )}
            </>
          ) : (
            <div style={{ padding: '0.75rem', borderRadius: '10px', backgroundColor: 'var(--bg-input)', color: 'var(--text-secondary)', fontSize: '0.78rem', lineHeight: 1.5 }}>
              {t('newManuscript.webNotice')}
            </div>
          )}

          {error && <div role="alert" style={{ color: 'var(--danger, #dc2626)', fontSize: '0.78rem', lineHeight: 1.45 }}>{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
            <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={isSubmitting}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              data-testid="new-manuscript-submit"
              disabled={isResolvingDefaults || isSubmitting}
              style={{ display: 'flex', alignItems: 'center', gap: '7px' }}
            >
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              {isSubmitting ? t('newManuscript.creatingAction') : t('newManuscript.createAction')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
