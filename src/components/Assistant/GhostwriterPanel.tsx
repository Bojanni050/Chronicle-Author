import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  Loader2,
  PenLine,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEpub } from '../../context/EpubContext';
import {
  getAiConfigErrorTranslationKey,
  useAssistantTranslation,
} from '../../i18n/assistantTranslations';
import type {
  AiProviderSettings,
  AssistantEngineStatus,
  GhostwriterInsertInput,
  GhostwriterInsertMode,
  GhostwriterSettings,
} from '../../types/assistant';
import {
  loadGhostwriterSettings,
  resetGhostwriterSettings,
  saveGhostwriterSettings,
} from '../../services/assistant/ghostwriterSettingsStorage';
import {
  AI_PROVIDER_SETTINGS_EVENT,
  AI_PROVIDER_SETTINGS_KEY,
  getAiProviderConfigError,
  loadAiProviderSettings,
} from '../../services/assistant/aiProviderSettingsStorage';
import {
  GHOSTWRITER_APPROX_DOWNLOAD_MB,
  GHOSTWRITER_MAX_INSTRUCTION_CHARS,
  GHOSTWRITER_MODEL_DTYPE,
  GHOSTWRITER_MODEL_ID,
} from '../../services/assistant/ghostwriterConfig';
import {
  createGhostwriterMessages,
  createGhostwriterPayloadPreview,
} from '../../services/assistant/ghostwriterService';
import { createManuscriptSnapshot } from '../../services/assistant/manuscriptSnapshotService';
import {
  deleteLocalGhostwriterModelCache,
  ensureLocalGhostwriterModel,
  generateGhostwriterText,
  isLocalGhostwriterModelLoaded,
  unloadLocalGhostwriterModel,
} from '../../services/assistant/localGhostwriterEngine';
import {
  createRemoteGhostwriterPayloadPreview,
  generateRemoteGhostwriterText,
} from '../../services/assistant/remoteGhostwriterEngine';
import {
  evaluateAssistantAccess,
  getGhostwriterProviderDescriptor,
} from '../../services/assistant/providerRegistry';
import './GhostwriterPanel.css';

interface GhostwriterPanelProps {
  onInsert: (input: GhostwriterInsertInput) => void;
}

export const GhostwriterPanel: React.FC<GhostwriterPanelProps> = ({ onInsert }) => {
  const { book, activeChapter, showNotification, openSettings } = useEpub();
  const { t } = useAssistantTranslation();
  const [settings, setSettings] = useState<GhostwriterSettings>(() => loadGhostwriterSettings());
  const settingsRef = useRef(settings);
  const [aiSettings, setAiSettings] = useState<AiProviderSettings>(() => loadAiProviderSettings());
  const [prompt, setPrompt] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [insertMode, setInsertMode] = useState<GhostwriterInsertMode>('cursor');
  const [acknowledgedPayload, setAcknowledgedPayload] = useState('');
  const [preview, setPreview] = useState('');
  const [engineStatus, setEngineStatus] = useState<AssistantEngineStatus>({ state: 'idle', progress: 0 });
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inserted, setInserted] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const operationRef = useRef(0);
  const mountedRef = useRef(true);

  const snapshot = useMemo(() => book ? createManuscriptSnapshot(book) : null, [book]);
  const contextText = useMemo(() => {
    if (!activeChapter || !snapshot) return '';
    return snapshot.chapters.find(chapter => chapter.id === activeChapter.id)?.text || '';
  }, [activeChapter, snapshot]);
  const messages = useMemo(() => createGhostwriterMessages(
    prompt,
    activeChapter?.title || '',
    contextText,
    includeContext
  ), [prompt, activeChapter?.title, contextText, includeContext]);
  const remoteProvider = aiSettings.provider === 'local' ? null : aiSettings.provider;
  const isLocalProvider = remoteProvider === null;
  const providerDescriptor = getGhostwriterProviderDescriptor(aiSettings.provider);
  const configError = getAiProviderConfigError(aiSettings);
  const cloudConsent = remoteProvider ? aiSettings.cloudOptIns[remoteProvider] : false;
  const providerModel = remoteProvider ? aiSettings.models[remoteProvider] : '';
  const providerDisplayName = remoteProvider === 'google'
    ? t('aiProviderGoogle')
    : remoteProvider === 'openrouter'
      ? t('aiProviderOpenRouter')
      : remoteProvider === 'custom'
        ? t('aiProviderCustom')
        : '';
  const providerReady = settings.enabled && (isLocalProvider
    ? settings.modelOptIn
    : Boolean(cloudConsent && !configError));
  const payloadPreview = useMemo(() => {
    if (isLocalProvider) return createGhostwriterPayloadPreview(messages);
    if (configError) {
      return JSON.stringify({
        provider: aiSettings.provider,
        configurationError: configError,
        messages,
      }, null, 2);
    }
    return createRemoteGhostwriterPayloadPreview(messages, aiSettings);
  }, [messages, isLocalProvider, configError, aiSettings]);
  const payloadAcknowledged = prompt.trim().length > 0 && acknowledgedPayload === payloadPreview;
  const modelLoaded = isLocalProvider && (engineStatus.state === 'ready' || isLocalGhostwriterModelLoaded());
  const controlsDisabled = isGenerating || engineStatus.state === 'loading';

  const persistSettings = useCallback((next: GhostwriterSettings) => {
    const saved = saveGhostwriterSettings(next);
    settingsRef.current = saved;
    setSettings(saved);
    return saved;
  }, []);

  const updateStatus = useCallback((status: AssistantEngineStatus) => {
    if (mountedRef.current) setEngineStatus(status);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      operationRef.current += 1;
      abortRef.current?.abort();
      void unloadLocalGhostwriterModel();
    };
  }, []);

  useEffect(() => {
    const handleProviderChange = (event: Event) => {
      if (event.type === AI_PROVIDER_SETTINGS_EVENT) {
        const detail = (event as CustomEvent<AiProviderSettings>).detail;
        setAiSettings(detail || loadAiProviderSettings());
        return;
      }
      if ((event as StorageEvent).key === AI_PROVIDER_SETTINGS_KEY) {
        setAiSettings(loadAiProviderSettings());
      }
    };
    window.addEventListener(AI_PROVIDER_SETTINGS_EVENT, handleProviderChange);
    window.addEventListener('storage', handleProviderChange);
    return () => {
      window.removeEventListener(AI_PROVIDER_SETTINGS_EVENT, handleProviderChange);
      window.removeEventListener('storage', handleProviderChange);
    };
  }, []);

  useEffect(() => {
    operationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
    setEngineStatus({ state: 'idle', progress: 0 });
    setPreview('');
    setAcknowledgedPayload('');
    setError('');
    setInserted(false);
    if (!isLocalProvider) void unloadLocalGhostwriterModel();
  }, [aiSettings, isLocalProvider]);

  const handleEnable = () => {
    persistSettings({ ...settingsRef.current, enabled: true });
    showNotification('success', t('ghostwriterEnabledNotice'));
  };

  const handleDisable = useCallback(() => {
    operationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    const cleared = resetGhostwriterSettings();
    settingsRef.current = cleared;
    setSettings(cleared);
    setPrompt('');
    setPreview('');
    setAcknowledgedPayload('');
    setError('');
    setInserted(false);
    setIsGenerating(false);
    setEngineStatus({ state: 'idle', progress: 0 });
    void unloadLocalGhostwriterModel();
    showNotification('info', t('ghostwriterDisabledNotice'));
  }, [showNotification, t]);

  const handleDownload = async () => {
    if (controlsDisabled) return;
    const operation = ++operationRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setEngineStatus({ state: 'loading', progress: 0 });
    try {
      await ensureLocalGhostwriterModel(GHOSTWRITER_MODEL_ID, {
        allowDownload: true,
        signal: controller.signal,
        onStatus: updateStatus,
      });
      if (!mountedRef.current || operation !== operationRef.current) return;
      persistSettings({ ...settingsRef.current, modelOptIn: true });
      showNotification('success', t('ghostwriterModelLoadedNotice'));
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current || operation !== operationRef.current) return;
      setError(cause instanceof Error ? cause.message : t('modelError'));
    } finally {
      if (operation === operationRef.current) abortRef.current = null;
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError(t('ghostwriterErrorEmpty'));
      return;
    }
    if (!payloadAcknowledged) {
      setError(t('ghostwriterErrorAcknowledge'));
      return;
    }
    const access = evaluateAssistantAccess({
      provider: providerDescriptor,
      providerEnabled: providerReady,
      capability: 'draft',
      dataScopes: includeContext ? ['manuscript', 'query'] : ['query'],
      cloudConsentGiven: isLocalProvider ? undefined : cloudConsent,
      payloadAcknowledged: true,
      payloadPreview,
      acknowledgedPayloadPreview: acknowledgedPayload,
    });
    if (!access.allowed) {
      setError(configError
        ? t(getAiConfigErrorTranslationKey(configError))
        : isLocalProvider
          ? t('ghostwriterErrorOptIn')
          : t('ghostwriterErrorRemoteOptIn'));
      return;
    }

    const operation = ++operationRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setInserted(false);
    setPreview('');
    setError('');
    try {
      const text = isLocalProvider
        ? await generateGhostwriterText(messages, {
          signal: controller.signal,
          onStatus: updateStatus,
        })
        : await generateRemoteGhostwriterText(messages, aiSettings, {
          signal: controller.signal,
          acknowledgedPayload,
        });
      if (!mountedRef.current || operation !== operationRef.current) return;
      setPreview(text);
      setAcknowledgedPayload('');
    } catch (cause) {
      if (controller.signal.aborted || !mountedRef.current || operation !== operationRef.current) return;
      setError(cause instanceof Error ? cause.message : t('modelError'));
    } finally {
      if (mountedRef.current && operation === operationRef.current) {
        setIsGenerating(false);
        abortRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    operationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
    setEngineStatus(isLocalProvider && isLocalGhostwriterModelLoaded()
      ? { state: 'ready', progress: 100 }
      : { state: 'idle', progress: 0 });
  };

  const handleDeleteModel = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    operationRef.current += 1;
    abortRef.current?.abort();
    setError('');
    try {
      await deleteLocalGhostwriterModelCache();
      if (!mountedRef.current) return;
      persistSettings({ ...settingsRef.current, modelOptIn: false });
      setEngineStatus({ state: 'idle', progress: 0 });
      setPreview('');
      setAcknowledgedPayload('');
      setConfirmDelete(false);
      showNotification('success', t('ghostwriterDeletedNotice'));
    } catch (cause) {
      if (mountedRef.current) setError(cause instanceof Error ? cause.message : t('modelError'));
    }
  };

  const handleInsert = () => {
    if (!activeChapter || !preview.trim()) {
      setError(t('ghostwriterInsertError'));
      return;
    }
    onInsert({ chapterId: activeChapter.id, text: preview, mode: insertMode });
    setPreview('');
    setAcknowledgedPayload('');
    setInserted(true);
    setError('');
  };

  if (!settings.enabled) {
    return (
      <section className="ghostwriter-onboarding">
        <div className="ghostwriter-onboarding-mark"><PenLine size={25} /></div>
        <span className="assistant-eyebrow">{t('ghostwriterTab')}</span>
        <h3>{t('ghostwriterEnableTitle')}</h3>
        <p>{t('ghostwriterEnableDescription')}</p>
        <button type="button" className="btn btn-primary" data-testid="ghostwriter-enable" onClick={handleEnable}>
          <Sparkles size={15} />
          <span>{t('ghostwriterEnableButton')}</span>
        </button>
        <div className="ghostwriter-privacy-note">
          <p>{t('ghostwriterPrivacyNote')}</p>
          <p>{t('providerFoundationNote')}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="ghostwriter-panel" aria-label={t('ghostwriterTab')}>
      {isLocalProvider ? (
      <div className="ghostwriter-model-card">
        <div className="ghostwriter-model-heading">
          <PenLine size={16} />
          <div>
            <h3>{t('ghostwriterModelTitle')}</h3>
            <span>{modelLoaded ? t('ghostwriterModelReady') : `${GHOSTWRITER_APPROX_DOWNLOAD_MB} MB · ${GHOSTWRITER_MODEL_DTYPE}`}</span>
          </div>
        </div>
        <p>{t('ghostwriterModelDescription')}</p>
        <p className="ghostwriter-download-notice">{t('ghostwriterDownloadNotice')}</p>
        {engineStatus.state === 'loading' && (
          <div className="ghostwriter-progress" role="status">
            <div><span>{t('modelLoading')}</span><span>{Math.round(engineStatus.progress)}%</span></div>
            <div className="assistant-progress-track"><span style={{ width: `${engineStatus.progress}%` }} /></div>
            {engineStatus.message && <small>{engineStatus.message}</small>}
          </div>
        )}
        <div className="ghostwriter-model-actions">
          {(!settings.modelOptIn || engineStatus.state === 'error') && (
            <button type="button" className="btn btn-secondary btn-sm" data-testid="ghostwriter-download" onClick={handleDownload} disabled={controlsDisabled}>
              <Download size={13} />
              <span>{engineStatus.state === 'error' ? t('ghostwriterRetryModel') : t('ghostwriterDownloadButton')}</span>
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleDisable} disabled={controlsDisabled}>
            <X size={13} />
            <span>{t('ghostwriterDisableButton')}</span>
          </button>
          {(settings.modelOptIn || modelLoaded) && (
            <button type="button" className="btn btn-ghost btn-sm ghostwriter-danger" onClick={handleDeleteModel} disabled={controlsDisabled}>
              <Trash2 size={13} />
              <span>{confirmDelete ? t('confirmDeleteModel') : t('ghostwriterDeleteModel')}</span>
            </button>
          )}
        </div>
        {confirmDelete && (
          <div className="ghostwriter-delete-confirm">
            <p>{t('ghostwriterDeleteWarning')}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
          </div>
        )}
      </div>
      ) : (
      <div className="ghostwriter-model-card ghostwriter-remote-card" data-testid="ghostwriter-remote-provider">
        <div className="ghostwriter-model-heading">
          <Cloud size={16} />
          <div>
            <h3>{providerDisplayName}</h3>
            <span>{configError ? t('aiProviderIncomplete') : providerModel}</span>
          </div>
        </div>
        <p>{t('ghostwriterRemoteDescription')}</p>
        <p className="ghostwriter-download-notice">
          {configError
            ? t(getAiConfigErrorTranslationKey(configError))
            : cloudConsent
              ? t('aiRemoteGenerationNote')
              : t('ghostwriterErrorRemoteOptIn')}
        </p>
        <div className="ghostwriter-model-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            data-testid="ghostwriter-ai-settings"
            onClick={() => openSettings('ai')}
            disabled={controlsDisabled}
          >
            <Settings size={13} />
            <span>{t('aiOpenSettings')}</span>
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleDisable} disabled={controlsDisabled}>
            <X size={13} />
            <span>{t('ghostwriterDisableButton')}</span>
          </button>
        </div>
      </div>
      )}

      <div className="ghostwriter-form">
        <label htmlFor="ghostwriter-instruction">{t('ghostwriterInstructionLabel')}</label>
        <textarea
          id="ghostwriter-instruction"
          data-testid="ghostwriter-instruction"
          value={prompt}
          maxLength={GHOSTWRITER_MAX_INSTRUCTION_CHARS}
          onChange={event => {
            setPrompt(event.target.value);
            setInserted(false);
          }}
          placeholder={t('ghostwriterInstructionPlaceholder')}
          rows={4}
          disabled={controlsDisabled}
        />
        <label className="ghostwriter-checklabel">
          <input
            type="checkbox"
            data-testid="ghostwriter-context"
            checked={includeContext}
            onChange={event => setIncludeContext(event.target.checked)}
            disabled={controlsDisabled || !activeChapter}
          />
          <span>{t('ghostwriterContextLabel')}</span>
        </label>

        <fieldset className="ghostwriter-mode" disabled={controlsDisabled}>
          <legend>{t('ghostwriterModeLabel')}</legend>
          <div>
            {(['cursor', 'append'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                className={insertMode === mode ? 'active' : ''}
                aria-pressed={insertMode === mode}
                onClick={() => setInsertMode(mode)}
              >
                {mode === 'cursor' ? t('ghostwriterModeCursor') : t('ghostwriterModeAppend')}
              </button>
            ))}
          </div>
        </fieldset>

        <details className="ghostwriter-payload">
          <summary>{t('ghostwriterPayloadLabel')}</summary>
          <p>{t('ghostwriterPayloadHelp')}</p>
          <pre data-testid="ghostwriter-payload">{payloadPreview}</pre>
        </details>
        <label className="ghostwriter-checklabel ghostwriter-acknowledge">
          <input
            type="checkbox"
            data-testid="ghostwriter-acknowledge"
            checked={payloadAcknowledged}
            onChange={event => setAcknowledgedPayload(event.target.checked ? payloadPreview : '')}
            disabled={controlsDisabled || !prompt.trim()}
          />
          <span>{t('ghostwriterAcknowledgeLabel')}</span>
        </label>

        <div className="ghostwriter-generate-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            data-testid="ghostwriter-generate"
            onClick={handleGenerate}
            disabled={controlsDisabled || !providerReady || !payloadAcknowledged}
          >
            {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>{isGenerating ? t('ghostwriterGenerating') : t('ghostwriterGenerateButton')}</span>
          </button>
          {controlsDisabled && (
            <button type="button" className="btn btn-ghost btn-sm" data-testid="ghostwriter-cancel" onClick={handleCancel}>
              {t('cancel')}
            </button>
          )}
        </div>
        {!providerReady && (
          <p className="ghostwriter-optin-hint">
            {configError
              ? t(getAiConfigErrorTranslationKey(configError))
              : isLocalProvider
                ? t('ghostwriterErrorOptIn')
                : t('ghostwriterErrorRemoteOptIn')}
          </p>
        )}
      </div>

      {error && <div className="assistant-error-message" role="alert">{error}</div>}
      {inserted && <div className="ghostwriter-inserted" role="status"><Check size={13} />{t('ghostwriterInsertedNotice')}</div>}

      {preview && (
        <section className="ghostwriter-preview" aria-label={t('ghostwriterPreviewTitle')}>
          <div className="ghostwriter-preview-heading">
            <h3>{t('ghostwriterPreviewTitle')}</h3>
            <span>{t('ghostwriterPreviewHint')}</span>
          </div>
          <textarea
            data-testid="ghostwriter-preview"
            value={preview}
            onChange={event => {
              setPreview(event.target.value);
              setInserted(false);
            }}
            rows={8}
            disabled={isGenerating}
          />
          <div className="ghostwriter-preview-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview('')}>{t('ghostwriterClearButton')}</button>
            <button type="button" className="btn btn-primary btn-sm" data-testid="ghostwriter-insert" onClick={handleInsert} disabled={!preview.trim() || !activeChapter}>
              <PenLine size={13} />
              <span>{t('ghostwriterInsertButton')}</span>
            </button>
          </div>
        </section>
      )}
    </section>
  );
};
