import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { CodexSuggestion, SourceRef } from '../../types/assistant';
import type { StoryTimeline } from '../../types/project';
import { useAssistantTranslation } from '../../i18n/assistantTranslations';
import { SourceEvidence } from './SourceEvidence';

export interface CodexAcceptanceValues {
  name?: string;
  alias?: string;
  title?: string;
  timelineId?: string;
  segmentId?: string;
  start?: number;
  duration?: number;
}

interface CodexSuggestionReviewProps {
  suggestion: CodexSuggestion;
  timelines: StoryTimeline[];
  stale: boolean;
  onAccept: (suggestion: CodexSuggestion, values: CodexAcceptanceValues) => void;
  onReject: (suggestionId: string) => void;
  onNavigate: (source: SourceRef) => void;
}

export const CodexSuggestionReview: React.FC<CodexSuggestionReviewProps> = ({
  suggestion,
  timelines,
  stale,
  onAccept,
  onReject,
  onNavigate,
}) => {
  const { t } = useAssistantTranslation();
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [title, setTitle] = useState('');
  const [timelineId, setTimelineId] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [start, setStart] = useState(0);
  const [duration, setDuration] = useState(1);

  useEffect(() => {
    setName(suggestion.kind === 'character' || suggestion.kind === 'location' ? suggestion.name : '');
    setAlias(suggestion.kind === 'alias' ? suggestion.alias : '');
    setTitle(suggestion.kind === 'timeline-event' ? suggestion.title : '');
    const firstTimeline = timelines[0];
    setTimelineId(firstTimeline?.id || '');
    setSegmentId(firstTimeline?.segments[0]?.id || '');
    setStart(0);
    setDuration(1);
  }, [suggestion, timelines]);

  const selectedTimeline = timelines.find(timeline => timeline.id === timelineId) || timelines[0];
  const kindLabel = suggestion.kind === 'character'
    ? t('characterSuggestion')
    : suggestion.kind === 'location'
      ? t('locationSuggestion')
      : suggestion.kind === 'alias'
        ? t('aliasSuggestion')
        : t('eventSuggestion');

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onAccept(suggestion, {
      name: name.trim(),
      alias: alias.trim(),
      title: title.trim(),
      timelineId: selectedTimeline?.id,
      segmentId: selectedTimeline?.segments.find(segment => segment.id === segmentId)?.id
        || selectedTimeline?.segments[0]?.id,
      start,
      duration,
    });
  };

  return (
    <article className="assistant-suggestion-card">
      <header className="assistant-card-header">
        <div>
          <span className="assistant-eyebrow">{kindLabel}</span>
          <h4>{suggestion.kind === 'alias' ? suggestion.entityName : suggestion.kind === 'timeline-event' ? suggestion.title : suggestion.name}</h4>
        </div>
        <span className={`assistant-confidence confidence-${suggestion.confidence}`}>
          {suggestion.confidence}
        </span>
      </header>

      <SourceEvidence evidence={[suggestion.evidence]} onNavigate={onNavigate} stale={stale} />

      <form onSubmit={handleSubmit} className="assistant-suggestion-form">
        {(suggestion.kind === 'character' || suggestion.kind === 'location') && (
          <label>
            <span>{t('editName')}</span>
            <input value={name} onChange={event => setName(event.target.value)} required />
          </label>
        )}

        {suggestion.kind === 'alias' && (
          <label>
            <span>{t('editAlias')}</span>
            <input value={alias} onChange={event => setAlias(event.target.value)} required />
          </label>
        )}

        {suggestion.kind === 'timeline-event' && (
          <>
            <label>
              <span>{t('eventTitle')}</span>
              <input value={title} onChange={event => setTitle(event.target.value)} required />
            </label>
            <div className="assistant-form-grid">
              <label>
                <span>{t('timeline')}</span>
                <select
                  value={selectedTimeline?.id || ''}
                  onChange={event => {
                    const nextTimeline = timelines.find(timeline => timeline.id === event.target.value);
                    setTimelineId(event.target.value);
                    setSegmentId(nextTimeline?.segments[0]?.id || '');
                  }}
                >
                  {timelines.map(timeline => <option key={timeline.id} value={timeline.id}>{timeline.title}</option>)}
                </select>
              </label>
              <label>
                <span>{t('segment')}</span>
                <select value={segmentId} onChange={event => setSegmentId(event.target.value)}>
                  {(selectedTimeline?.segments || []).map(segment => (
                    <option key={segment.id} value={segment.id}>{segment.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t('start')}</span>
                <input type="number" min="0" step="any" value={start} onChange={event => setStart(Number(event.target.value))} required />
              </label>
              <label>
                <span>{t('duration')}</span>
                <input type="number" min="0.0001" step="any" value={duration} onChange={event => setDuration(Number(event.target.value))} required />
              </label>
            </div>
          </>
        )}

        <div className="assistant-card-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onReject(suggestion.id)}>
            <X size={13} />
            <span>{t('reject')}</span>
          </button>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={suggestion.kind === 'timeline-event' && timelines.length === 0}
          >
            <Check size={13} />
            <span>{t('accept')}</span>
          </button>
        </div>
      </form>
    </article>
  );
};
