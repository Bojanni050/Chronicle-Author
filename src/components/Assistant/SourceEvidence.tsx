import React from 'react';
import { ExternalLink, Quote } from 'lucide-react';
import type { SourceRef } from '../../types/assistant';
import { useAssistantTranslation } from '../../i18n/assistantTranslations';

interface SourceEvidenceProps {
  evidence: SourceRef[];
  onNavigate: (source: SourceRef) => void;
  stale?: boolean;
}

export const SourceEvidence: React.FC<SourceEvidenceProps> = ({
  evidence,
  onNavigate,
  stale = false,
}) => {
  const { t } = useAssistantTranslation();
  if (evidence.length === 0) return null;

  return (
    <div className="assistant-evidence-list">
      {evidence.map((source, index) => {
        const canNavigate = source.sourceType === 'manuscript' && Boolean(source.chapterId);
        return (
          <figure className="assistant-evidence" key={`${source.sourceType}-${source.chapterId || source.entityId || 'source'}-${index}`}>
            <Quote size={13} aria-hidden="true" />
            <blockquote>{source.quote}</blockquote>
            <figcaption>
              <span>{source.label || source.sourceType}</span>
              {canNavigate && (
                <button
                  type="button"
                  className="assistant-source-link"
                  onClick={() => onNavigate(source)}
                  title={stale ? t('staleSource') : t('openSource')}
                >
                  <ExternalLink size={12} />
                  <span>{t('openSource')}</span>
                </button>
              )}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
};
