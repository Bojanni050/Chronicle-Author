import type { EpubBook } from '../../types/project';
import type {
  CodexSuggestion,
  ManuscriptBlock,
  ManuscriptSnapshot,
  SourceRef,
} from '../../types/assistant';
import { findPhraseOffset } from './manuscriptSnapshotService';
import { hashText, normalizeWhitespace } from './textUtils';

const CANDIDATE_STOPWORDS = new Set([
  'a', 'an', 'and', 'but', 'by', 'chapter', 'he', 'her', 'his', 'i', 'in', 'it', 'she', 'so',
  'the', 'they', 'this', 'we', 'when', 'where', 'you', 'your',
  'al', 'aan', 'als', 'bij', 'dan', 'dat', 'de', 'den', 'der', 'des', 'die', 'dit', 'een',
  'er', 'haar', 'hem', 'het', 'hij', 'in', 'je', 'naar', 'onder', 'op', 'over', 'toen',
  'uit', 'van', 'voor', 'we', 'welke', 'zij', 'zijn',
  'a', 'ao', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'ela', 'ele', 'em', 'eu', 'na',
  'no', 'o', 'os', 'para', 'por', 'qual', 'quando', 'que', 'se', 'um', 'uma',
  'am', 'ca', 'care', 'ce', 'cum', 'de', 'ei', 'ea', 'în', 'la', 'pe', 'pentru', 'si',
  'un', 'o',
]);

const LOCATION_SUFFIXES = new Set([
  'station', 'castle', 'house', 'river', 'forest', 'city', 'town', 'hotel', 'airport', 'garden',
  'kasteel', 'huis', 'rivier', 'bos', 'stad', 'dorp', 'hotel', 'station', 'tuin',
  'estação', 'castelo', 'casa', 'rio', 'floresta', 'cidade', 'vila', 'jardim',
  'gară', 'gare', 'château', 'castel', 'casă', 'râu', 'pădure', 'oraș', 'grădină',
]);

const LOCATION_CUES = new Set([
  'in', 'at', 'to', 'from', 'into', 'near', 'outside', 'inside', 'towards',
  'in', 'op', 'naar', 'van', 'bij', 'binnen', 'buiten', 'tegenover',
  'em', 'no', 'na', 'para', 'de', 'perto', 'dentro', 'fora',
  'în', 'pe', 'la', 'spre', 'din', 'aproape', 'înăuntru', 'afară',
]);

const KNOWN_AS_CUES = [
  'known as',
  'aka',
  'bekend als',
  'genoemd',
  'conhecido como',
  'conhecida como',
  'chamado',
  'chamada',
  'cunoscut ca',
  'cunoscută ca',
  'numit',
  'numită',
];

const EVENT_CUE_PATTERN = /\b(the next morning|the following day|the next day|that evening|de volgende ochtend|de volgende dag|die avond|dezelfde avond|no dia seguinte|na manhã seguinte|naquela noite|a doua zi|în acea seară|mai târziu)\b/iu;
const CAPITALIZED_PATTERN = /(?<![\p{L}\p{N}])[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[\p{Lu}][\p{L}\p{M}'’-]*|de|van|der|den|da|do|das|dos|la|le)){0,4}(?![\p{L}\p{N}])/gu;

interface Candidate {
  surface: string;
  count: number;
  firstBlock: ManuscriptBlock;
  locationScore: number;
}

function evidenceForBlock(block: ManuscriptBlock): SourceRef {
  return {
    ...block.source,
    quote: normalizeWhitespace(block.text).slice(0, 500),
  };
}

function splitAliases(value?: string): string[] {
  return (value || '').split(/[,;\n]/).map(normalizeWhitespace).filter(Boolean);
}

function locationScore(block: ManuscriptBlock, candidate: string, matchIndex: number): number {
  const words = candidate.toLocaleLowerCase().split(/\s+/);
  const suffix = words[words.length - 1];
  const before = block.text.slice(Math.max(0, matchIndex - 35), matchIndex).toLocaleLowerCase();
  const precedingWord = before.match(/[\p{L}]+$/u)?.[0] || '';
  return (LOCATION_SUFFIXES.has(suffix) ? 2 : 0) + (LOCATION_CUES.has(precedingWord) ? 1 : 0);
}

function findEntityCandidates(
  book: EpubBook,
  snapshot: ManuscriptSnapshot
): CodexSuggestion[] {
  const knownPhrases = new Set<string>();
  (book.writerData?.characters || []).forEach(character => {
    [character.name, ...splitAliases(character.aliases)].forEach(name => {
      knownPhrases.add(name.toLocaleLowerCase());
    });
  });
  (book.writerData?.locations || []).forEach(location => {
    [location.name, ...splitAliases(location.aliases)].forEach(name => {
      knownPhrases.add(name.toLocaleLowerCase());
    });
  });

  const candidates = new Map<string, Candidate>();
  snapshot.blocks.forEach(block => {
    CAPITALIZED_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = CAPITALIZED_PATTERN.exec(block.text)) !== null) {
      const surface = normalizeWhitespace(match[0]);
      const key = surface.toLocaleLowerCase();
      const words = surface.split(/\s+/);
      if (surface.length < 3 || words.every(word => word.length <= 2)) continue;
      if (CANDIDATE_STOPWORDS.has(key) || CANDIDATE_STOPWORDS.has(words[0].toLocaleLowerCase())) continue;
      if (knownPhrases.has(key)) continue;
      if ([...knownPhrases].some(known => key.includes(known) || known.includes(key))) continue;

      const current = candidates.get(key) || {
        surface,
        count: 0,
        firstBlock: block,
        locationScore: 0,
      };
      current.count += 1;
      current.locationScore = Math.max(
        current.locationScore,
        locationScore(block, surface, match.index)
      );
      candidates.set(key, current);
    }
  });

  return [...candidates.values()]
    .filter(candidate => {
      const wordCount = candidate.surface.split(/\s+/).length;
      return candidate.count >= 2 || (wordCount > 1 && candidate.locationScore > 0);
    })
    .sort((left, right) => right.count - left.count || right.locationScore - left.locationScore)
    .slice(0, 30)
    .map(candidate => {
      const common = {
        id: `suggestion-${hashText(`${candidate.surface}|${candidate.firstBlock.id}`)}`,
        confidence: candidate.count >= 4 ? 'high' as const : candidate.count >= 2 ? 'medium' as const : 'low' as const,
        occurrenceCount: candidate.count,
        evidence: evidenceForBlock(candidate.firstBlock),
        aliases: [],
      };
      return candidate.locationScore > 0 ? {
        ...common,
        kind: 'location' as const,
        name: candidate.surface,
      } : {
        ...common,
        kind: 'character' as const,
        name: candidate.surface,
      };
    });
}

function findAliasSuggestions(
  book: EpubBook,
  snapshot: ManuscriptSnapshot
): CodexSuggestion[] {
  const suggestions: CodexSuggestion[] = [];
  const entities = [
    ...(book.writerData?.characters || []).map(entity => ({ ...entity, entityType: 'character' as const })),
    ...(book.writerData?.locations || []).map(entity => ({ ...entity, entityType: 'location' as const })),
  ];

  entities.forEach(entity => {
    const existingAliases = new Set(splitAliases(entity.aliases).map(alias => alias.toLocaleLowerCase()));
    snapshot.blocks.forEach(block => {
      const nameOffset = findPhraseOffset(block.text, entity.name);
      if (nameOffset < 0) return;
      const window = block.text.slice(nameOffset + entity.name.length, nameOffset + entity.name.length + 140);
      const lowerWindow = window.toLocaleLowerCase();
      let cueEnd = -1;

      KNOWN_AS_CUES.forEach(cue => {
        const cueOffset = lowerWindow.indexOf(cue);
        if (cueOffset >= 0) cueEnd = Math.max(cueEnd, cueOffset + cue.length);
      });
      if (cueEnd < 0) return;

      const aliasMatch = window.slice(cueEnd).match(/^[\s"“']*([\p{Lu}][\p{L}\p{M}'’-]+)/u);
      const alias = aliasMatch?.[1] ? normalizeWhitespace(aliasMatch[1]) : '';
      if (!alias || alias.toLocaleLowerCase() === entity.name.toLocaleLowerCase()) return;
      if (existingAliases.has(alias.toLocaleLowerCase())) return;
      if (suggestions.some(item => item.kind === 'alias' && item.entityId === entity.id && item.alias.toLocaleLowerCase() === alias.toLocaleLowerCase())) return;

      suggestions.push({
        id: `suggestion-${hashText(`alias|${entity.id}|${alias}|${block.id}`)}`,
        kind: 'alias',
        entityType: entity.entityType,
        entityId: entity.id,
        entityName: entity.name,
        alias,
        confidence: 'high',
        occurrenceCount: 1,
        evidence: evidenceForBlock(block),
      });
      existingAliases.add(alias.toLocaleLowerCase());
    });
  });

  return suggestions.slice(0, 20);
}

function findEventSuggestions(snapshot: ManuscriptSnapshot): CodexSuggestion[] {
  const suggestions: CodexSuggestion[] = [];

  snapshot.blocks.forEach(block => {
    const sentences = block.text.match(/[^.!?…]+[.!?…]?/g) || [block.text];
    const sentence = sentences.find(item => EVENT_CUE_PATTERN.test(item));
    if (!sentence) return;
    const title = normalizeWhitespace(sentence).slice(0, 140);
    if (!title) return;

    suggestions.push({
      id: `suggestion-${hashText(`event|${title}|${block.id}`)}`,
      kind: 'timeline-event',
      title,
      description: 'Review this extractive event candidate and choose its timeline position before accepting.',
      confidence: 'low',
      occurrenceCount: 1,
      evidence: evidenceForBlock(block),
    });
  });

  return suggestions.slice(0, 15);
}

export function createCodexSuggestions(
  book: EpubBook,
  snapshot: ManuscriptSnapshot
): CodexSuggestion[] {
  return [
    ...findAliasSuggestions(book, snapshot),
    ...findEntityCandidates(book, snapshot),
    ...findEventSuggestions(snapshot),
  ];
}
