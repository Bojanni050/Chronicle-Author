import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEpub } from '../../context/EpubContext';
import type {
  GhostwriterInsertInput,
  GhostwriterInsertRequest,
  SourceNavigationRequest,
  SourceRef,
} from '../../types/assistant';
import { WysiwygEditor } from './WysiwygEditor';
import { CharacterSheetPanel } from '../Characters/CharacterSheetPanel';
import { CharacterDetailModal } from '../Characters/CharacterDetailModal';
import { LocationCodexPanel } from '../Locations/LocationCodexPanel';
import { LocationDetailModal } from '../Locations/LocationDetailModal';

const AssistantPanel = React.lazy(() => import('../Assistant/AssistantPanel').then(module => ({
  default: module.AssistantPanel,
})));

export const EditorContainer: React.FC = () => {
  const {
    bookSessionId,
    activeChapter,
    isCharacterSidebarOpen,
    setIsCharacterSidebarOpen,
    isLocationSidebarOpen,
    setIsLocationSidebarOpen,
    isCommentsSidebarOpen,
    setIsCommentsSidebarOpen,
    setActiveChapterId,
  } = useEpub();

  const [modalCharacterId, setModalCharacterId] = useState<string | null>(null);
  const [modalLocationId, setModalLocationId] = useState<string | null>(null);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [assistantSourceRequest, setAssistantSourceRequest] = useState<SourceNavigationRequest | null>(null);
  const [ghostwriterInsertRequest, setGhostwriterInsertRequest] = useState<GhostwriterInsertRequest | null>(null);
  const assistantRequestIdRef = useRef(0);
  const ghostwriterRequestIdRef = useRef(0);

  useEffect(() => {
    if (isCharacterSidebarOpen || isLocationSidebarOpen || isCommentsSidebarOpen) {
      setIsAssistantOpen(false);
    }
  }, [isCharacterSidebarOpen, isLocationSidebarOpen, isCommentsSidebarOpen]);

  const closeOtherDrawers = useCallback(() => {
    setIsCharacterSidebarOpen(false);
    setIsLocationSidebarOpen(false);
    setIsCommentsSidebarOpen(false);
  }, [setIsCharacterSidebarOpen, setIsLocationSidebarOpen, setIsCommentsSidebarOpen]);

  const handleToggleAssistant = useCallback(() => {
    const nextOpen = !isAssistantOpen;
    if (nextOpen) closeOtherDrawers();
    setIsAssistantOpen(nextOpen);
  }, [isAssistantOpen, closeOtherDrawers]);

  const handleNavigateSource = useCallback((source: SourceRef) => {
    if (!source.chapterId) return;
    closeOtherDrawers();
    assistantRequestIdRef.current += 1;
    setAssistantSourceRequest({
      requestId: assistantRequestIdRef.current,
      source,
    });
    if (source.chapterId !== activeChapter?.id) setActiveChapterId(source.chapterId);
    setIsAssistantOpen(true);
  }, [activeChapter?.id, closeOtherDrawers, setActiveChapterId]);

  const handleAssistantSourceHandled = useCallback(() => {
    setAssistantSourceRequest(null);
  }, []);

  const handleInsertGhostwriter = useCallback((input: GhostwriterInsertInput) => {
    ghostwriterRequestIdRef.current += 1;
    if (input.chapterId !== activeChapter?.id) setActiveChapterId(input.chapterId);
    setGhostwriterInsertRequest({
      ...input,
      requestId: ghostwriterRequestIdRef.current,
    });
    setIsAssistantOpen(true);
  }, [activeChapter?.id, setActiveChapterId]);

  const handleGhostwriterInsertHandled = useCallback(() => {
    setGhostwriterInsertRequest(null);
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', flex: 1, overflow: 'hidden' }}>
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Main WYSIWYG Writing Canvas */}
        <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
          <WysiwygEditor
            key={`${bookSessionId}_${activeChapter?.id || 'none'}`}
            isAssistantOpen={isAssistantOpen}
            onToggleAssistant={handleToggleAssistant}
            assistantSourceRequest={assistantSourceRequest}
            onAssistantSourceHandled={handleAssistantSourceHandled}
            ghostwriterInsertRequest={ghostwriterInsertRequest}
            onGhostwriterInsertHandled={handleGhostwriterInsertHandled}
          />
        </div>

        {/* Character Sheet Sidebar Drawer */}
        {isCharacterSidebarOpen && (
          <CharacterSheetPanel
            onExpandModal={id => setModalCharacterId(id)}
            onClose={() => setIsCharacterSidebarOpen(false)}
          />
        )}

        {/* Location Codex Sidebar Drawer */}
        {isLocationSidebarOpen && (
          <LocationCodexPanel
            onExpandModal={id => setModalLocationId(id)}
            onClose={() => setIsLocationSidebarOpen(false)}
          />
        )}

        <React.Suspense fallback={null}>
          <AssistantPanel
            isOpen={isAssistantOpen}
            onClose={() => setIsAssistantOpen(false)}
            onNavigateSource={handleNavigateSource}
            onInsertGhostwriter={handleInsertGhostwriter}
          />
        </React.Suspense>
      </div>

      {/* Deep-Dive Modals */}
      <CharacterDetailModal
        characterId={modalCharacterId}
        isOpen={!!modalCharacterId}
        onClose={() => setModalCharacterId(null)}
      />
      <LocationDetailModal
        locationId={modalLocationId}
        isOpen={!!modalLocationId}
        onClose={() => setModalLocationId(null)}
      />
    </div>
  );
};
