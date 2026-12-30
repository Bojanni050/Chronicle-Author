import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Database,
  Download,
  ExternalLink,
  FileSearch,
  GitBranch,
  Loader2,
  PenLine,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEpub } from '../../context/EpubContext';
import { useAssistantTranslation } from '../../i18n/assistantTranslations';
import type { EpubBook } from '../../types/project';
import type {
  AssistantEngineStatus,
  AssistantSearchResult,
  AssistantSettings,
  CodexSuggestion,
  GhostwriterInsertInput,
  ManuscriptSnapshot,
  SourceRef,
  StoryIssue,
  StoryThreadAnalysis,
  StoryThreadFinding,
} from '../../types/assistant';
import {
  loadAssistantSettings,
  saveAssistantSettings,
} from '../../services/assistant/assistantSettingsStorage';
import { createManuscriptSnapshot } from '../../services/assistant/manuscriptSnapshotService';
import { searchManuscript } from '../../services/assistant/searchService';
import { runStoryCheck } from '../../services/assistant/storyCheckService';
import { createCodexSuggestions } from '../../services/assistant/codexSuggestionService';
import {
  createStoryThreadCommentId,
  DEFAULT_ABSENCE_CHAPTER_THRESHOLD,
  runStoryThreadAnalysis,
} from '../../services/assistant/storyThreadService';
import { createThreadCommentChapterContent } from '../../services/assistant/threadCommentService';
import { searchWithLocalEmbeddings } from '../../services/assistant/semanticSearchService';
import {
  deleteLocalEmbeddingModelCache,
  ensureLocalEmbeddingModel,
  isLocalEmbeddingModelLoaded,
  LOCAL_MODEL_APPROX_DOWNLOAD_MB,
  unloadLocalEmbeddingModel,
} from '../../services/assistant/localEmbeddingEngine';
import { clearAssistantIndexes } from '../../services/assistant/assistantIndexStorage';
import { SourceEvidence } from './SourceEvidence';
import {
  CodexAcceptanceValues,
  CodexSuggestionReview,
} from './CodexSuggestionReview';
import { StoryThreadReview } from './StoryThreadReview';
import { GhostwriterPanel } from './GhostwriterPanel';
import { resetGhostwriterSettings } from '../../services/assistant/ghostwriterSettingsStorage';
import { unloadLocalGhostwriterModel } from '../../services/assistant/localGhostwriterEngine';
import './AssistantPanel.css';

interface AssistantPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateSource: (source: SourceRef) => void;
  onInsertGhostwriter: (input: GhostwriterInsertInput) => void;
}

type AssistantTab = 'search' | 'story' | 'threads' | 'ghostwriter' | 'codex';

interface AssistantInputRevision {
  bookKey: string;
  manuscriptFingerprint: string;
  characters: unknown;
  locations: unknown;
  timelines: unknown;
}

function createInputRevision(book: EpubBook | null): AssistantInputRevision | null {
  if (!book) return null;
  const snapshot = createManuscriptSnapshot(book);
  return {
    bookKey: snapshot.bookKey,
    manuscriptFingerprint: snapshot.fingerprint,
    characters: book.writerData?.characters,
    locations: book.writerData?.locations,
    timelines: book.writerData?.timelines,
  };
}

function inputRevisionsEqual(
  left: AssistantInputRevision | null,
  right: AssistantInputRevision | null
): boolean {
  if (!left || !right) return left === right;
  return left.bookKey === right.bookKey
    && left.manuscriptFingerprint === right.manuscriptFingerprint
    && left.characters === right.characters
    && left.locations === right.locations
    && left.timelines === right.timelines;
}

const splitAliases = (value?: string) => (value || '')
  .split(/[,;\n]/)
  .map(alias => alias.trim())
  .filter(Boolean);

const AssistantPanelContent: React.FC<Omit<AssistantPanelProps, 'isOpen'>> = ({
  onClose,
  onNavigateSource,
  onInsertGhostwriter,
}) => {
  const {
    book,
    characters,
    locations,
    timelines,
    comments,
    showNotification,
    addComment,
    addCharacter,
    updateCharacter,
    addLocation,
    updateLocation,
    addTimelineEvent,
  } = useEpub();
  const { t } = useAssistantTranslation();
  const [settings, setSettings] = useState<AssistantSettings>(() => loadAssistantSettings());
  const [activeTab, setActiveTab] = useState<AssistantTab>('search');
  const [query, setQuery] = useState('');
  const [searchOrder, setSearchOrder] = useState<'relevance' | 'manuscript'>('relevance');
  const [searchResults, setSearchResults] = useState<AssistantSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [engineStatus, setEngineStatus] = useState<AssistantEngineStatus>({ state: 'idle', progress: 0 });
  const [searchProgress, setSearchProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  const [issues, setIssues] = useState<StoryIssue[]>([]);
  const [hasStoryRun, setHasStoryRun] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [storyError, setStoryError] = useState('');
  const [dismissedIssueIds, setDismissedIssueIds] = useState<Set<string>>(new Set());
  const [suggestions, setSuggestions] = useState<CodexSuggestion[]>([]);
  const [hasSuggestionRun, setHasSuggestionRun] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [codexError, setCodexError] = useState('');
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(new Set());
  const [threadAnalysis, setThreadAnalysis] = useState<StoryThreadAnalysis | null>(null);
  const [hasThreadRun, setHasThreadRun] = useState(false);
  const [isAnalyzingThreads, setIsAnalyzingThreads] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [threadResultsStale, setThreadResultsStale] = useState(false);
  const [dismissedThreadIds, setDismissedThreadIds] = useState<Set<string>>(new Set());
  const [absenceThreshold, setAbsenceThreshold] = useState(DEFAULT_ABSENCE_CHAPTER_THRESHOLD);
  const [threadCommentError, setThreadCommentError] = useState('');
  const [resultsStale, setResultsStale] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const snapshotRef = useRef<{ book: EpubBook; snapshot: ManuscriptSnapshot } | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const modelAbortRef = useRef<AbortController | null>(null);
  const threadRunRef = useRef(0);
  const threadCommentIdsRef = useRef<Set<string>>(new Set());
  const previousInputRevisionRef = useRef<AssistantInputRevision | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      threadRunRef.current += 1;
      searchAbortRef.current?.abort();
      modelAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const nextRevision = createInputRevision(book);
    if (inputRevisionsEqual(previousInputRevisionRef.current, nextRevision)) return;
    previousInputRevisionRef.current = nextRevision;
    threadRunRef.current += 1;
    snapshotRef.current = null;
    searchAbortRef.current?.abort();
    threadCommentIdsRef.current.clear();
    setSearchResults([]);
    setHasSearched(false);
    setIssues([]);
    setHasStoryRun(false);
    setThreadAnalysis(null);
    setHasThreadRun(false);
    setThreadResultsStale(true);
    setThreadError('');
    setThreadCommentError('');
    setDismissedThreadIds(new Set());
    setResultsStale(true);
    setIsSearching(false);
    setIsAnalyzingThreads(false);
    setSearchProgress(null);
  }, [book]);

  useEffect(() => {
    const existingIds = new Set(comments.map(comment => comment.id));
    threadCommentIdsRef.current.forEach(id => {
      if (!existingIds.has(id)) threadCommentIdsRef.current.delete(id);
    });
  }, [comments]);

  const persistSettings = useCallback((next: AssistantSettings) => {
    const saved = saveAssistantSettings(next);
    setSettings(saved);
    return saved;
  }, []);

  const ensureSnapshot = useCallback(() => {
    if (!book) return null;
    if (snapshotRef.current?.book === book) return snapshotRef.current.snapshot;
    const snapshot = createManuscriptSnapshot(book);
    snapshotRef.current = { book, snapshot };
    return snapshot;
  }, [book]);

  const handleEnable = () => {
    persistSettings({ ...settings, enabled: true });
    showNotification('success', t('enabledNotice'));
  };

  const handleDisable = async () => {
    threadRunRef.current += 1;
    searchAbortRef.current?.abort();
    modelAbortRef.current?.abort();
    resetGhostwriterSettings();
    await unloadLocalGhostwriterModel();
    await unloadLocalEmbeddingModel();
    persistSettings({ ...settings, enabled: false, semanticOptIn: false });
    snapshotRef.current = null;
    setSearchResults([]);
    setHasSearched(false);
    setIssues([]);
    setHasStoryRun(false);
    setDismissedIssueIds(new Set());
    setSuggestions([]);
    setHasSuggestionRun(false);
    setDismissedSuggestionIds(new Set());
    setThreadAnalysis(null);
    setHasThreadRun(false);
    setDismissedThreadIds(new Set());
    setThreadResultsStale(false);
    setThreadError('');
    setThreadCommentError('');
    threadCommentIdsRef.current.clear();
    setSearchError('');
    setStoryError('');
    setCodexError('');
    setSearchProgress(null);
    setIsSearching(false);
    setIsChecking(false);
    setIsSuggesting(false);
    setIsAnalyzingThreads(false);
    setResultsStale(false);
    setEngineStatus({ state: 'idle', progress: 0 });
    showNotification('info', t('disabledNotice'));
  };

  const handleDownloadModel = async () => {
    modelAbortRef.current?.abort();
    const controller = new AbortController();
    modelAbortRef.current = controller;
    persistSettings({ ...settings, semanticOptIn: true });
    setSearchError('');

    try {
      await ensureLocalEmbeddingModel(settings.localModelId, {
        allowDownload: true,
        signal: controller.signal,
        onStatus: status => {
          if (mountedRef.current) setEngineStatus(status);
        },
      });
      if (mountedRef.current) showNotification('success', t('modelReady'));
    } catch (error) {
      if (controller.signal.aborted) return;
      if (mountedRef.current) {
        setSearchError(error instanceof Error ? error.message : t('modelError'));
      }
    }
  };

  const handleDisableSemantic = async () => {
    modelAbortRef.current?.abort();
    await unloadLocalEmbeddingModel();
    persistSettings({ ...settings, semanticOptIn: false });
    setEngineStatus({ state: 'idle', progress: 0 });
  };

  const handleDeleteModelData = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setIsDeleting(true);
    setSearchError('');
    try {
      await deleteLocalEmbeddingModelCache(settings.localModelId);
      await clearAssistantIndexes();
      persistSettings({ ...settings, semanticOptIn: false });
      setEngineStatus({ state: 'idle', progress: 0 });
      setConfirmDelete(false);
      showNotification('success', t('clearDataDone'));
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : t('modelError'));
    } finally {
      if (mountedRef.current) setIsDeleting(false);
    }
  };

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    const snapshot = ensureSnapshot();
    if (!snapshot || !query.trim()) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setIsSearching(true);
    setHasSearched(false);
    setSearchError('');
    setResultsStale(false);
    setSearchProgress(null);

    try {
      const results = settings.semanticOptIn
        ? await searchWithLocalEmbeddings(snapshot, query, {
            modelId: settings.localModelId,
            allowDownload: false,
            signal: controller.signal,
            order: searchOrder,
            onStatus: status => {
              if (mountedRef.current) setEngineStatus(status);
            },
            onProgress: (current, total, title) => {
              if (mountedRef.current) setSearchProgress({ current, total, title });
            },
          })
        : searchManuscript(snapshot, query, { order: searchOrder });
      if (!controller.signal.aborted && mountedRef.current) {
        setSearchResults(results);
        setHasSearched(true);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (mountedRef.current) {
        setSearchError(error instanceof Error ? error.message : t('modelError'));
      }
    } finally {
      if (mountedRef.current && searchAbortRef.current === controller) {
        setIsSearching(false);
        setSearchProgress(null);
      }
    }
  };

  const handleRunStoryCheck = async () => {
    if (!book) return;
    const snapshot = ensureSnapshot();
    if (!snapshot) return;
    setIsChecking(true);
    setHasStoryRun(false);
    setStoryError('');
    setResultsStale(false);
    await new Promise(resolve => setTimeout(resolve, 0));

    try {
      setIssues(runStoryCheck(book, snapshot));
      setHasStoryRun(true);
    } catch (error) {
      setStoryError(error instanceof Error ? error.message : String(error));
    } finally {
      if (mountedRef.current) setIsChecking(false);
    }
  };

  const handleRunThreads = async () => {
    if (!book) return;
    const snapshot = ensureSnapshot();
    if (!snapshot) return;
    const runId = ++threadRunRef.current;
    setIsAnalyzingThreads(true);
    setHasThreadRun(false);
    setThreadError('');
    setThreadCommentError('');
    setThreadResultsStale(false);
    await new Promise(resolve => setTimeout(resolve, 0));

    try {
      const result = runStoryThreadAnalysis(book, snapshot, {
        absenceChapterThreshold: absenceThreshold,
      });
      if (!mountedRef.current || runId !== threadRunRef.current) return;
      setThreadAnalysis(result);
      setHasThreadRun(true);
      setDismissedThreadIds(new Set());
    } catch (error) {
      if (mountedRef.current && runId === threadRunRef.current) {
        setThreadError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (mountedRef.current && runId === threadRunRef.current) {
        setIsAnalyzingThreads(false);
      }
    }
  };

  const handleCreateThreadComment = (finding: StoryThreadFinding, commentText: string) => {
    const note = commentText.trim();
    const commentId = createStoryThreadCommentId(finding);
    if (!note) {
      setThreadCommentError(t('threadCommentError'));
      return;
    }

    const currentSnapshot = ensureSnapshot();
    if (!currentSnapshot
      || currentSnapshot.bookKey !== finding.bookKey
      || currentSnapshot.fingerprint !== finding.manuscriptFingerprint
      || !currentSnapshot.chapters.some(chapter => chapter.id === finding.commentTarget.chapterId)) {
      setThreadResultsStale(true);
      setThreadCommentError(t('manuscriptChanged'));
      return;
    }

    if (threadCommentIdsRef.current.has(commentId) || comments.some(comment => comment.id === commentId)) {
      threadCommentIdsRef.current.add(commentId);
      setThreadCommentError(t('threadCommentExists'));
      return;
    }

    const targetChapter = book?.chapters.find(chapter => chapter.id === finding.commentTarget.chapterId);
    const newChapterContent = targetChapter
      ? createThreadCommentChapterContent(
          targetChapter.content,
          finding.commentTarget,
          commentId
        )
      : null;
    if (!newChapterContent) {
      setThreadCommentError(t('threadCommentSourceError'));
      return;
    }

    threadCommentIdsRef.current.add(commentId);
    try {
      // The detached-DOM helper changes highlight markup only after an exact
      // quote match. The existing action remains the sole book mutation path.
      addComment(
        finding.commentTarget.chapterId,
        finding.commentTarget.selectedText,
        note,
        undefined,
        commentId,
        newChapterContent
      );
      setThreadCommentError('');
    } catch {
      threadCommentIdsRef.current.delete(commentId);
      setThreadCommentError(t('threadCommentError'));
    }
  };

  const handleFindSuggestions = async () => {
    if (!book) return;
    const snapshot = ensureSnapshot();
    if (!snapshot) return;
    setIsSuggesting(true);
    setHasSuggestionRun(false);
    setCodexError('');
    setResultsStale(false);
    await new Promise(resolve => setTimeout(resolve, 0));

    try {
      setSuggestions(createCodexSuggestions(book, snapshot));
      setHasSuggestionRun(true);
    } catch (error) {
      setCodexError(error instanceof Error ? error.message : String(error));
    } finally {
      if (mountedRef.current) setIsSuggesting(false);
    }
  };

  const handleAcceptSuggestion = (suggestion: CodexSuggestion, values: CodexAcceptanceValues) => {
    try {
      if (suggestion.kind === 'character') {
        const name = values.name?.trim();
        if (!name) throw new Error('Name is required');
        addCharacter({ name, aliases: suggestion.aliases.join(', ') });
        showNotification('success', t('acceptedCharacter'));
      } else if (suggestion.kind === 'location') {
        const name = values.name?.trim();
        if (!name) throw new Error('Name is required');
        addLocation({ name, aliases: suggestion.aliases.join(', ') });
        showNotification('success', t('acceptedLocation'));
      } else if (suggestion.kind === 'alias') {
        const alias = values.alias?.trim();
        if (!alias) throw new Error('Alias is required');
        if (suggestion.entityType === 'character') {
          const character = characters.find(item => item.id === suggestion.entityId);
          if (!character) throw new Error('Character not found');
          const aliases = [...new Set([...splitAliases(character.aliases), alias])];
          updateCharacter(character.id, { aliases: aliases.join(', ') });
        } else {
          const location = locations.find(item => item.id === suggestion.entityId);
          if (!location) throw new Error('Location not found');
          const aliases = [...new Set([...splitAliases(location.aliases), alias])];
          updateLocation(location.id, { aliases: aliases.join(', ') });
        }
        showNotification('success', t('acceptedAlias'));
      } else {
        const title = values.title?.trim();
        const start = values.start ?? Number.NaN;
        const duration = values.duration ?? Number.NaN;
        const timeline = timelines.find(item => item.id === values.timelineId);
        const segment = timeline?.segments.find(item => item.id === values.segmentId);
        if (!title || !timeline || !segment || !Number.isFinite(start) || start < 0 || !Number.isFinite(duration) || duration <= 0) {
          throw new Error('Invalid timeline event');
        }
        addTimelineEvent(timeline.id, segment.id, {
          title,
          description: suggestion.description,
          start,
          duration,
          characters: [],
        });
        showNotification('success', t('acceptedEvent'));
      }
      setSuggestions(current => current.filter(item => item.id !== suggestion.id));
      setCodexError('');
    } catch {
      setCodexError(t('acceptError'));
    }
  };

  const visibleIssues = issues.filter(issue => !dismissedIssueIds.has(issue.id));
  const visibleSuggestions = suggestions.filter(suggestion => !dismissedSuggestionIds.has(suggestion.id));
  const threadFindings = threadAnalysis?.findings || [];
  const visibleThreads = threadFindings.filter(finding => !dismissedThreadIds.has(finding.id));
  const isThreadCommentCreated = (finding: StoryThreadFinding) => {
    const commentId = createStoryThreadCommentId(finding);
    return threadCommentIdsRef.current.has(commentId)
      || comments.some(comment => comment.id === commentId);
  };
  const modelLoaded = engineStatus.state === 'ready' || isLocalEmbeddingModelLoaded();

  return (
    <aside className="assistant-panel" aria-label={t('panelTitle')}>
      <header className="assistant-panel-header">
        <div className="assistant-brand-row">
          <div className="assistant-brand-mark"><Sparkles size={18} /></div>
          <div className="assistant-heading-copy">
            <span className="assistant-eyebrow">Chronicle / Editorial desk</span>
            <h2>{t('panelTitle')}</h2>
            <p>{t('panelSubtitle')}</p>
          </div>
          <button type="button" className="btn-icon btn-sm" onClick={onClose} aria-label={t('close')}>
            <X size={16} />
          </button>
        </div>
        <div className="assistant-status-line">
          <span className="assistant-local-dot" />
          <span>{t('localOnly')}</span>
          <span className="assistant-status-separator">/</span>
          <span>{t('optionalAi')}</span>
        </div>
      </header>

      {!settings.enabled ? (
        <div className="assistant-onboarding">
          <div className="assistant-onboarding-icon"><ShieldCheck size={28} /></div>
          <span className="assistant-eyebrow">{t('optionalAi')}</span>
          <h3>{t('enableTitle')}</h3>
          <p>{t('enableDescription')}</p>
          <button type="button" className="btn btn-primary" onClick={handleEnable}>
            <Sparkles size={15} />
            <span>{t('enableButton')}</span>
          </button>
          <div className="assistant-privacy-note">
            <p>{t('privacyNote')}</p>
            <p>{t('providerFoundationNote')}</p>
          </div>
        </div>
      ) : (
        <>
          <nav className="assistant-tabs" role="tablist" aria-label={t('panelTitle')}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'search'}
              className={activeTab === 'search' ? 'active' : ''}
              onClick={() => setActiveTab('search')}
            >
              <Search size={14} />
              <span>{t('searchTab')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'story'}
              className={activeTab === 'story' ? 'active' : ''}
              onClick={() => setActiveTab('story')}
            >
              <BookOpenCheck size={14} />
              <span>{t('storyTab')}</span>
              {visibleIssues.length > 0 && <span className="assistant-tab-count">{visibleIssues.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'threads'}
              className={activeTab === 'threads' ? 'active' : ''}
              data-testid="threads-tab"
              onClick={() => setActiveTab('threads')}
            >
              <GitBranch size={14} />
              <span>{t('threadsTab')}</span>
              {visibleThreads.length > 0 && <span className="assistant-tab-count">{visibleThreads.length}</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ghostwriter'}
              className={activeTab === 'ghostwriter' ? 'active' : ''}
              data-testid="ghostwriter-tab"
              onClick={() => setActiveTab('ghostwriter')}
            >
              <PenLine size={14} />
              <span>{t('ghostwriterTab')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'codex'}
              className={activeTab === 'codex' ? 'active' : ''}
              onClick={() => setActiveTab('codex')}
            >
              <Database size={14} />
              <span>{t('codexTab')}</span>
              {visibleSuggestions.length > 0 && <span className="assistant-tab-count">{visibleSuggestions.length}</span>}
            </button>
          </nav>

          <div className="assistant-panel-scroll" role="tabpanel">
            {resultsStale && (searchResults.length > 0 || issues.length > 0) && (
              <div className="assistant-stale-warning">{t('manuscriptChanged')}</div>
            )}

            {activeTab === 'search' && (
              <section className="assistant-tab-section">
                <form className="assistant-search-form" onSubmit={handleSearch}>
                  <label htmlFor="assistant-query">{t('queryLabel')}</label>
                  <div className="assistant-search-input-row">
                    <input
                      id="assistant-query"
                      value={query}
                      onChange={event => {
                        setQuery(event.target.value);
                        setHasSearched(false);
                      }}
                      placeholder={t('searchPlaceholder')}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={isSearching || !query.trim()}>
                      {isSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                      <span>{isSearching ? t('searching') : t('searchButton')}</span>
                    </button>
                  </div>
                  <div className="assistant-order-control">
                    {(['relevance', 'manuscript'] as const).map(order => (
                      <button
                        key={order}
                        type="button"
                        className={searchOrder === order ? 'active' : ''}
                        onClick={() => setSearchOrder(order)}
                      >
                        {order === 'relevance' ? t('relevance') : t('manuscriptOrder')}
                      </button>
                    ))}
                  </div>
                </form>

                <div className="assistant-model-card">
                  <div className="assistant-model-card-header">
                    <Database size={15} />
                    <div>
                      <h3>{t('semanticTitle')}</h3>
                      <span>{modelLoaded ? t('modelReady') : `${LOCAL_MODEL_APPROX_DOWNLOAD_MB} MB · q8`}</span>
                    </div>
                  </div>
                  <p>{t('semanticDescription')}</p>
                  <p className="assistant-model-notice">{t('modelDownloadNotice')}</p>
                  {engineStatus.state === 'loading' && (
                    <div className="assistant-model-progress">
                      <div><span>{t('modelLoading')}</span><span>{Math.round(engineStatus.progress)}%</span></div>
                      <div className="assistant-progress-track"><span style={{ width: `${engineStatus.progress}%` }} /></div>
                      {engineStatus.message && <small>{engineStatus.message}</small>}
                    </div>
                  )}
                  {searchProgress && (
                    <div className="assistant-search-progress">
                      <Loader2 size={12} className="animate-spin" />
                      <span>{searchProgress.title} · {searchProgress.current + 1}/{searchProgress.total}</span>
                    </div>
                  )}
                  <div className="assistant-model-actions">
                    {(!settings.semanticOptIn || engineStatus.state === 'error') && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadModel} disabled={engineStatus.state === 'loading'}>
                        <Download size={13} />
                        <span>{engineStatus.state === 'error' ? t('retryModel') : t('downloadModel')}</span>
                      </button>
                    )}
                    {settings.semanticOptIn && engineStatus.state !== 'error' && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={handleDisableSemantic}>
                        <X size={13} />
                        <span>{t('disableSemantic')}</span>
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm assistant-danger-button" onClick={handleDeleteModelData} disabled={isDeleting}>
                      <Trash2 size={13} />
                      <span>{confirmDelete ? t('confirmDeleteModel') : t('deleteModelData')}</span>
                    </button>
                  </div>
                  {confirmDelete && (
                    <div className="assistant-delete-confirm">
                      <p>{t('deleteWarning')}</p>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
                    </div>
                  )}
                </div>

                {searchError && <div className="assistant-error-message" role="alert">{searchError}</div>}
                {!isSearching && hasSearched && searchResults.length === 0 && !searchError && (
                  <div className="assistant-empty-state"><FileSearch size={22} /><p>{t('noResults')}</p></div>
                )}

                <div className="assistant-results-list">
                  {searchResults.map(result => (
                    <article className="assistant-result-card" key={result.chunk.id}>
                      <header>
                        <span>{result.chunk.source.label}</span>
                        {typeof result.semanticScore === 'number' && (
                          <span title={t('semanticScore')}>{Math.round(result.semanticScore * 100)}%</span>
                        )}
                      </header>
                      <p className="assistant-result-excerpt">{result.excerpt}</p>
                      {result.matchedTerms.length > 0 && (
                        <div className="assistant-match-terms">{result.matchedTerms.map(term => <span key={term}>{term}</span>)}</div>
                      )}
                      <button type="button" className="assistant-source-link" onClick={() => onNavigateSource(result.chunk.source)}>
                        <ExternalLink size={12} />
                        <span>{t('openSource')}</span>
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {activeTab === 'story' && (
              <section className="assistant-tab-section">
                <div className="assistant-section-intro">
                  <p>{t('storyIntro')}</p>
                  <span>{t('deterministicNote')}</span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleRunStoryCheck} disabled={isChecking}>
                    {isChecking ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    <span>{isChecking ? t('running') : t('runStoryCheck')}</span>
                  </button>
                </div>
                {storyError && <div className="assistant-error-message" role="alert">{storyError}</div>}
                {!isChecking && hasStoryRun && issues.length === 0 && <div className="assistant-empty-state"><BookOpenCheck size={22} /><p>{t('noIssues')}</p></div>}
                {visibleIssues.length > 0 && <div className="assistant-section-count">{t('issuesFound', { count: visibleIssues.length })}</div>}
                <div className="assistant-results-list">
                  {visibleIssues.map(issue => (
                    <article className="assistant-issue-card" key={issue.id}>
                      <header className="assistant-card-header">
                        <div>
                          <span className="assistant-eyebrow">
                            {issue.ruleId === 'attribute-conflict'
                              ? t('ruleAttribute')
                              : issue.ruleId === 'alias-collision'
                                ? t('ruleAlias')
                                : t('ruleTimeline')}
                          </span>
                          <h4>{issue.title}</h4>
                        </div>
                        <span className={`assistant-confidence confidence-${issue.confidence}`}>
                          {issue.confidence === 'high'
                            ? t('confidenceHigh')
                            : issue.confidence === 'medium'
                              ? t('confidenceMedium')
                              : t('confidenceLow')}
                        </span>
                      </header>
                      <p>{issue.description}</p>
                      <SourceEvidence evidence={issue.evidence} onNavigate={onNavigateSource} stale={resultsStale} />
                      <div className="assistant-card-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setDismissedIssueIds(current => new Set(current).add(issue.id))}
                        >
                          <X size={13} />
                          <span>{t('dismiss')}</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {activeTab === 'threads' && (
              <section className="assistant-tab-section">
                <div className="assistant-section-intro">
                  <p>{t('threadsIntro')}</p>
                  <span>{t('threadsScopeNote')}</span>
                  <div className="assistant-thread-controls">
                    <label htmlFor="assistant-absence-threshold">
                      <span>{t('absenceThreshold')}</span>
                      <input
                        id="assistant-absence-threshold"
                        type="number"
                        min={1}
                        max={99}
                        value={absenceThreshold}
                        onChange={event => {
                          setAbsenceThreshold(Math.min(99, Math.max(1, Number(event.target.value) || 1)));
                          if (threadAnalysis) setThreadResultsStale(true);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      data-testid="run-threads"
                      onClick={handleRunThreads}
                      disabled={isAnalyzingThreads}
                    >
                      {isAnalyzingThreads ? <Loader2 size={14} className="animate-spin" /> : <GitBranch size={14} />}
                      <span>{isAnalyzingThreads ? t('running') : t('runThreads')}</span>
                    </button>
                  </div>
                </div>
                {threadResultsStale && threadAnalysis && (
                  <div className="assistant-stale-warning">{t('manuscriptChanged')}</div>
                )}
                {threadError && <div className="assistant-error-message" role="alert">{threadError}</div>}
                {threadCommentError && <div className="assistant-error-message" role="alert">{threadCommentError}</div>}
                {!isAnalyzingThreads && hasThreadRun && threadFindings.length === 0 && (
                  <div className="assistant-empty-state"><GitBranch size={22} /><p>{t('noThreads')}</p></div>
                )}
                {visibleThreads.length > 0 && (
                  <div className="assistant-section-count">{t('threadsFound', { count: visibleThreads.length })}</div>
                )}
                <div className="assistant-results-list">
                  {visibleThreads.map(finding => (
                    <StoryThreadReview
                      key={finding.id}
                      finding={finding}
                      stale={threadResultsStale}
                      commentCreated={isThreadCommentCreated(finding)}
                      onNavigate={onNavigateSource}
                      onDismiss={id => {
                        setDismissedThreadIds(current => new Set(current).add(id));
                        setThreadCommentError('');
                      }}
                      onCreateComment={handleCreateThreadComment}
                    />
                  ))}
                </div>
              </section>
            )}

            {activeTab === 'ghostwriter' && (
              <GhostwriterPanel onInsert={onInsertGhostwriter} />
            )}

            {activeTab === 'codex' && (
              <section className="assistant-tab-section">
                <div className="assistant-section-intro">
                  <p>{t('codexIntro')}</p>
                  <span>{t('deterministicNote')}</span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleFindSuggestions} disabled={isSuggesting}>
                    {isSuggesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    <span>{isSuggesting ? t('running') : t('findSuggestions')}</span>
                  </button>
                </div>
                {codexError && <div className="assistant-error-message" role="alert">{codexError}</div>}
                {resultsStale && suggestions.length > 0 && <div className="assistant-stale-warning">{t('suggestionsStale')}</div>}
                {!isSuggesting && hasSuggestionRun && suggestions.length === 0 && <div className="assistant-empty-state"><Database size={22} /><p>{t('noSuggestions')}</p></div>}
                <div className="assistant-results-list">
                  {visibleSuggestions.map(suggestion => (
                    <CodexSuggestionReview
                      key={suggestion.id}
                      suggestion={suggestion}
                      timelines={timelines}
                      stale={resultsStale}
                      onAccept={handleAcceptSuggestion}
                      onReject={id => setDismissedSuggestionIds(current => new Set(current).add(id))}
                      onNavigate={onNavigateSource}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>

          <footer className="assistant-panel-footer">
            <p>{t('footerLocal')}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleDisable}>
              <X size={13} />
              <span>{t('disableAi')}</span>
            </button>
          </footer>
        </>
      )}
    </aside>
  );
};

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  isOpen,
  onClose,
  onNavigateSource,
  onInsertGhostwriter,
}) => {
  if (!isOpen) return null;
  return (
    <AssistantPanelContent
      onClose={onClose}
      onNavigateSource={onNavigateSource}
      onInsertGhostwriter={onInsertGhostwriter}
    />
  );
};
