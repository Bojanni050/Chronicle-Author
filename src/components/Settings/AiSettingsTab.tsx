import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  Route,
  Save,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useEpub } from '../../context/EpubContext';
import {
  getAiConfigErrorTranslationKey,
  useAssistantTranslation,
} from '../../i18n/assistantTranslations';
import type { AiProviderId } from '../../types/assistant';
import {
  getAiProviderConfigError,
  loadAiProviderSettings,
  saveAiProviderSettings,
} from '../../services/assistant/aiProviderSettingsStorage';
import './AiSettingsTab.css';

const MODEL_PLACEHOLDERS = {
  google: 'gemini-2.5-flash',
  openrouter: 'openai/gpt-4o-mini',
  custom: 'my-local-model',
} as const;

const PROVIDER_IDS: AiProviderId[] = ['local', 'google', 'openrouter', 'custom'];

export const AiSettingsTab: React.FC = () => {
  const { showNotification } = useEpub();
  const { t } = useAssistantTranslation();
  const [draft, setDraft] = useState(() => loadAiProviderSettings());
  const [showKey, setShowKey] = useState(false);
  const [dirty, setDirty] = useState(false);
  const selectedRemote = draft.provider === 'local' ? null : draft.provider;
  const configError = getAiProviderConfigError(draft);
  const cloudConsent = selectedRemote ? draft.cloudOptIns[selectedRemote] : false;
  const remoteReady = Boolean(selectedRemote && !configError && cloudConsent);

  const providerOptions: Array<{
    id: AiProviderId;
    name: string;
    description: string;
    badge: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'local',
      name: t('aiProviderLocal'),
      description: t('aiProviderLocalDescription'),
      badge: t('aiProviderLocalBadge'),
      icon: <Cpu size={19} />,
    },
    {
      id: 'google',
      name: t('aiProviderGoogle'),
      description: t('aiProviderGoogleDescription'),
      badge: t('aiProviderCloudBadge'),
      icon: <Globe size={19} />,
    },
    {
      id: 'openrouter',
      name: t('aiProviderOpenRouter'),
      description: t('aiProviderOpenRouterDescription'),
      badge: t('aiProviderCloudBadge'),
      icon: <Route size={19} />,
    },
    {
      id: 'custom',
      name: t('aiProviderCustom'),
      description: t('aiProviderCustomDescription'),
      badge: t('aiProviderCloudBadge'),
      icon: <Server size={19} />,
    },
  ];

  const selectProvider = (provider: AiProviderId) => {
    setDraft(current => ({ ...current, provider }));
    setShowKey(false);
    setDirty(true);
  };

  const handleProviderKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = PROVIDER_IDS.indexOf(draft.provider);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % PROVIDER_IDS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + PROVIDER_IDS.length) % PROVIDER_IDS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = PROVIDER_IDS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextProvider = PROVIDER_IDS[nextIndex];
    selectProvider(nextProvider);
    event.currentTarget.querySelector<HTMLElement>(`[data-testid="ai-provider-${nextProvider}"]`)?.focus();
  };

  const handleSave = () => {
    const saved = saveAiProviderSettings(draft);
    setDraft(saved);
    setDirty(false);
    showNotification('success', t('aiSettingsSaved'));
  };

  return (
    <section className="ai-settings" data-testid="ai-settings-panel" aria-labelledby="ai-settings-title">
      <header className="ai-settings-header">
        <div className="ai-settings-heading-mark"><Cloud size={20} /></div>
        <div>
          <h4 id="ai-settings-title">{t('aiSettingsTitle')}</h4>
          <p>{t('aiSettingsDescription')}</p>
        </div>
      </header>

      <div className="ai-settings-local-note">
        <ShieldCheck size={15} />
        <span>{t('aiSemanticLocalNote')}</span>
      </div>

      <div
        className="ai-provider-grid"
        role="radiogroup"
        aria-label={t('aiSettingsTitle')}
        onKeyDown={handleProviderKeyDown}
      >
        {providerOptions.map(option => {
          const selected = draft.provider === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              className={`ai-provider-card${selected ? ' active' : ''}`}
              data-testid={`ai-provider-${option.id}`}
              onClick={() => selectProvider(option.id)}
            >
              <span className="ai-provider-icon">{option.icon}</span>
              <span className="ai-provider-copy">
                <span className="ai-provider-name">{option.name}</span>
                <span className="ai-provider-description">{option.description}</span>
                <span className={`ai-provider-badge${option.id === 'local' ? ' local' : ''}`}>{option.badge}</span>
              </span>
              {selected && <CheckCircle2 className="ai-provider-check" size={17} />}
            </button>
          );
        })}
      </div>

      <div className="ai-provider-detail">
        <div className="ai-provider-detail-heading">
          <h5>{t('aiConfigurationLabel')}</h5>
          <span className={remoteReady || draft.provider === 'local' ? 'ready' : ''}>
            {draft.provider === 'local'
              ? t('aiProviderLocalBadge')
              : remoteReady
                ? t('aiProviderReady')
                : t('aiProviderIncomplete')}
          </span>
        </div>

        {draft.provider === 'local' ? (
          <p className="ai-provider-generation-note">{t('aiLocalGenerationNote')}</p>
        ) : selectedRemote && (
          <div className="ai-provider-form">
            <div className="ai-settings-field">
              <label htmlFor="ai-provider-model">{t('aiModelLabel')}</label>
              <input
                id="ai-provider-model"
                data-testid="ai-model-input"
                type="text"
                value={draft.models[selectedRemote]}
                placeholder={MODEL_PLACEHOLDERS[selectedRemote]}
                autoComplete="off"
                onChange={event => {
                  const value = event.target.value;
                  setDraft(current => ({
                    ...current,
                    models: { ...current.models, [selectedRemote]: value },
                  }));
                  setDirty(true);
                }}
              />
            </div>

            {selectedRemote === 'custom' && (
              <div className="ai-settings-field ai-settings-field-wide">
                <label htmlFor="ai-provider-endpoint">{t('aiEndpointLabel')}</label>
                <input
                  id="ai-provider-endpoint"
                  data-testid="ai-endpoint-input"
                  type="url"
                  value={draft.customEndpoint}
                  placeholder="http://localhost:8080/v1/chat/completions"
                  autoComplete="url"
                  onChange={event => {
                    const value = event.target.value;
                    setDraft(current => ({ ...current, customEndpoint: value }));
                    setDirty(true);
                  }}
                />
                <small>{t('aiEndpointHint')}</small>
              </div>
            )}

            <div className="ai-settings-field ai-settings-field-wide">
              <label htmlFor="ai-provider-key">
                {selectedRemote === 'custom' ? t('aiApiKeyOptional') : t('aiApiKeyLabel')}
              </label>
              <div className="ai-key-input">
                <input
                  id="ai-provider-key"
                  data-testid="ai-api-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={draft.apiKeys[selectedRemote]}
                  autoComplete="off"
                  onChange={event => {
                    const value = event.target.value;
                    setDraft(current => ({
                      ...current,
                      apiKeys: { ...current.apiKeys, [selectedRemote]: value },
                    }));
                    setDirty(true);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={showKey ? t('aiHideKey') : t('aiShowKey')}
                  title={showKey ? t('aiHideKey') : t('aiShowKey')}
                  onClick={() => setShowKey(current => !current)}
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <small>{t('aiApiKeyStorageNote')}</small>
            </div>

            <label className="ai-cloud-consent">
              <input
                data-testid="ai-cloud-consent"
                type="checkbox"
                checked={cloudConsent}
                onChange={event => {
                  const checked = event.target.checked;
                  setDraft(current => ({
                    ...current,
                    cloudOptIns: { ...current.cloudOptIns, [selectedRemote]: checked },
                  }));
                  setDirty(true);
                }}
              />
              <span>
                <strong>{t('aiCloudConsentLabel')}</strong>
                <small>{t('aiCloudConsentHint')}</small>
              </span>
            </label>

            <div className={`ai-config-status${remoteReady ? ' ready' : ''}`} data-testid="ai-config-status">
              {remoteReady ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>
                {configError
                  ? t(getAiConfigErrorTranslationKey(configError))
                  : remoteReady
                    ? t('aiRemoteGenerationNote')
                    : t('ghostwriterErrorRemoteOptIn')}
              </span>
            </div>
          </div>
        )}
      </div>

      <footer className="ai-settings-footer">
        <button type="button" className="btn btn-primary" data-testid="ai-settings-save" onClick={handleSave}>
          <Save size={15} />
          <span>{t('aiSaveSettings')}{dirty ? ' •' : ''}</span>
        </button>
        <span>{t('aiSettingsNoNetwork')}</span>
      </footer>
    </section>
  );
};
