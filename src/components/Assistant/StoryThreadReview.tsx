import React, { useEffect, useState } from 'react';
import { Check, GitBranch, MessageSquare, UserRound, X } from 'lucide-react';
import type { StoryThreadFinding } from '../../types/assistant';
import type { SourceRef } from '../../types/assistant';
import { useAssistantTranslation } from '../../i18n/assistantTranslations';
import { SourceEvidence } from './SourceEvidence';

interface StoryThreadReviewProps {
  finding: StoryThreadFinding;
  stale: boolean;
  commentCreated: boolean;
  onNavigate: (source: SourceRef) => void;
  onDismiss: (id: string) => void;
  onCreateComment: (finding: StoryThreadFinding, commentText: string) => void;
}

export const StoryThreadReview: React.FC<StoryThreadReviewProps> = ({
  finding,
  stale,
  commentCreated,
  onNavigate,
  onDismiss,
  onCreateComment,
}) => {
  const { t } = useAssistantTranslation();
  const [commentText, setCommentText] = useState(finding.commentTarget.suggestedComment);

  useEffect(() => {
    setCommentText(finding.commentTarget.suggestedComment);
  }, [finding.id, finding.commentTarget.suggestedComment]);

  const isAbsence = finding.kind === 'character-absence';
  const confidenceLabel = finding.confidence === 'high'
    ? t('confidenceHigh')
    : finding.confidence === 'medium'
      ? t('confidenceMedium')
      : t('confidenceLow');

  return (
    <article className="assistant-issue-card assistant-thread-card" data-testid="thread-finding" data-thread-id={finding.id}>
      <header className="assistant-card-header">
        <div>
          <span className="assistant-eyebrow">
            {isAbsence ? <UserRound size={11} aria-hidden="true" /> : <GitBranch size={11} aria-hidden="true" />}
            {' '}{isAbsence ? t('threadAbsence') : t('threadOpenPromise')}
          </span>
          <h4>{finding.title}</h4>
        </div>
        <span className={`assistant-confidence confidence-${finding.confidence}`}>
          {confidenceLabel}
        </span>
      </header>
      <p>{finding.description}</p>
      <SourceEvidence evidence={finding.evidence} onNavigate={onNavigate} stale={stale} />

      <div className="assistant-thread-comment-form">
        <label htmlFor={`thread-comment-${finding.id}`}>{t('threadCommentLabel')}</label>
        <textarea
          id={`thread-comment-${finding.id}`}
          data-testid="thread-comment-input"
          value={commentText}
          onChange={event => setCommentText(event.target.value)}
          rows={3}
          disabled={commentCreated || stale}
        />
        <p className="assistant-thread-comment-hint">{t('threadCommentHint')}</p>
      </div>

      <div className="assistant-card-actions">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          data-testid="dismiss-thread"
          onClick={() => onDismiss(finding.id)}
        >
          <X size={13} />
          <span>{t('dismiss')}</span>
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          data-testid="make-thread-comment"
          disabled={commentCreated || stale || !commentText.trim()}
          onClick={() => onCreateComment(finding, commentText)}
        >
          {commentCreated ? <Check size={13} /> : <MessageSquare size={13} />}
          <span>{commentCreated ? t('commentCreated') : t('makeComment')}</span>
        </button>
      </div>
    </article>
  );
};
