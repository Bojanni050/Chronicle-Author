import type { EpubBook } from '../../types/project';
import type {
  ManuscriptBlock,
  ManuscriptSnapshot,
  SourceRef,
  StoryIssue,
} from '../../types/assistant';
import {
  createManuscriptSource,
  findFirstMention,
  findPhraseOffset,
} from './manuscriptSnapshotService';
import { escapeRegExp, hashText, normalizeWhitespace } from './textUtils';

export const STORY_RULE_PACK_VERSION = '1.0.0';

const EYE_COLORS: Record<string, string> = {
  blue: 'blue',
  Blauw: 'blue',
  azul: 'blue',
  albastru: 'blue',
  green: 'green',
  groen: 'green',
  verde: 'green',
  brown: 'brown',
  bruin: 'brown',
  castanho: 'brown',
  marrom: 'brown',
  caprui: 'brown',
  'căprui': 'brown',
  gray: 'gray',
  grey: 'gray',
  grijs: 'gray',
  cinza: 'gray',
  gri: 'gray',
  black: 'black',
  zwart: 'black',
  preto: 'black',
  negru: 'black',
  hazel: 'hazel',
  avela: 'hazel',
  avelã: 'hazel',
};

const EYE_WORD_PATTERN = /\b(eyes?|ogen|olhos?|ochi)\b/iu;
const NAME_PART_STOPWORDS = new Set([
  'the', 'a', 'an', 'de', 'het', 'van', 'der', 'den', 'mr', 'mrs', 'ms', 'dr', 'prof',
  'lord', 'lady', 'king', 'queen', 'prince', 'princess', 'capt', 'captain', 'detective',
]);

function splitAliases(value?: string): string[] {
  return (value || '')
    .split(/[,;\n]/)
    .map(alias => normalizeWhitespace(alias))
    .filter(alias => alias.length >= 2);
}

function extractEyeColors(text: string): Set<string> {
  const colors = new Set<string>();
  const eyeMatch = EYE_WORD_PATTERN.exec(text);
  if (!eyeMatch || eyeMatch.index === undefined) return colors;

  const windowStart = Math.max(0, eyeMatch.index - 70);
  const windowEnd = Math.min(text.length, eyeMatch.index + eyeMatch[0].length + 90);
  const window = text.slice(windowStart, windowEnd);

  Object.entries(EYE_COLORS).forEach(([surface, canonical]) => {
    if (new RegExp(`\\b${escapeRegExp(surface)}\\b`, 'iu').test(window)) colors.add(canonical);
  });
  return colors;
}

function codexSource(
  bookKey: string,
  entityType: 'character' | 'location' | 'timeline',
  entityId: string,
  label: string,
  quote: string,
  timelineEventId?: string
): SourceRef {
  return {
    sourceType: entityType === 'timeline' ? 'timeline' : 'codex',
    bookKey,
    entityId,
    timelineEventId,
    label,
    quote: normalizeWhitespace(quote).slice(0, 500) || label,
  };
}

function manuscriptBlockSource(
  snapshot: ManuscriptSnapshot,
  block: ManuscriptBlock
): SourceRef {
  const chapter = snapshot.chapters.find(item => item.id === block.chapterId);
  if (chapter) {
    return createManuscriptSource(
      chapter,
      snapshot.bookKey,
      block.startOffset,
      block.endOffset,
      block.blockIndex
    );
  }
  return block.source;
}

function makeIssue(
  ruleId: StoryIssue['ruleId'],
  confidence: StoryIssue['confidence'],
  title: string,
  description: string,
  evidence: SourceRef[]
): StoryIssue {
  return {
    id: `issue-${hashText(`${ruleId}|${title}|${evidence.map(item => item.quote).join('|')}`)}`,
    ruleId,
    rulePackVersion: STORY_RULE_PACK_VERSION,
    confidence,
    title,
    description,
    evidence: evidence.filter(item => normalizeWhitespace(item.quote).length > 0),
  };
}

function checkAttributeConflicts(book: EpubBook, snapshot: ManuscriptSnapshot): StoryIssue[] {
  const issues: StoryIssue[] = [];
  const characters = book.writerData?.characters || [];
  const namePartFrequency = new Map<string, number>();
  characters.forEach(character => {
    const parts = new Set(character.name.split(/[\s,.-]+/).map(part => part.toLocaleLowerCase()).filter(Boolean));
    parts.forEach(part => namePartFrequency.set(part, (namePartFrequency.get(part) || 0) + 1));
  });

  characters.forEach(character => {
    const codexText = [
      character.appearance || '',
      ...(character.traits || []).map(trait => trait.text),
    ].join('\n');
    const codexColors = extractEyeColors(codexText);
    if (codexColors.size !== 1) return;
    const codexColor = [...codexColors][0];
    const uniqueNameParts = character.name
      .split(/[\s,.-]+/)
      .filter(part => {
        const normalized = part.toLocaleLowerCase();
        return part.length >= 3
          && !NAME_PART_STOPWORDS.has(normalized)
          && namePartFrequency.get(normalized) === 1;
      });
    const phrases = [character.name, ...splitAliases(character.aliases), ...uniqueNameParts].filter(Boolean);
    const conflicts = new Map<string, ManuscriptBlock[]>();

    snapshot.blocks.forEach(block => {
      const mentionsCharacter = phrases.some(phrase => findPhraseOffset(block.text, phrase) >= 0);
      if (!mentionsCharacter) return;
      const manuscriptColors = extractEyeColors(block.text);
      if (manuscriptColors.size === 0 || manuscriptColors.has(codexColor)) return;

      manuscriptColors.forEach(color => {
        if (color === codexColor) return;
        conflicts.set(color, [...(conflicts.get(color) || []), block]);
      });
    });

    if (conflicts.size === 0) return;
    const evidence = [codexSource(
      snapshot.bookKey,
      'character',
      character.id,
      character.name,
      character.appearance || codexText
    )];
    const encounteredColors: string[] = [];

    conflicts.forEach((blocks, color) => {
      encounteredColors.push(color);
      blocks.slice(0, 2).forEach(block => evidence.push(manuscriptBlockSource(snapshot, block)));
    });

    issues.push(makeIssue(
      'attribute-conflict',
      'medium',
      `Possible eye-color conflict: ${character.name}`,
      `The codex describes ${codexColor} eyes, while the cited manuscript passages suggest ${encounteredColors.join(', ')}. Review the context before changing anything.`,
      evidence
    ));
  });

  return issues;
}

function checkAliasCollisions(book: EpubBook, snapshot: ManuscriptSnapshot): StoryIssue[] {
  const entities = new Map<string, Array<{
    type: 'character' | 'location';
    id: string;
    name: string;
    phrase: string;
    fullName: boolean;
  }>>();

  const register = (
    type: 'character' | 'location',
    id: string,
    name: string,
    aliases?: string
  ) => {
    [{ phrase: name, fullName: true }, ...splitAliases(aliases).map(phrase => ({ phrase, fullName: false }))]
      .filter(item => normalizeWhitespace(item.phrase).length >= 3)
      .forEach(item => {
        const key = normalizeWhitespace(item.phrase).toLocaleLowerCase();
        const current = entities.get(key) || [];
        if (!current.some(entity => entity.type === type && entity.id === id)) {
          current.push({ type, id, name, phrase: item.phrase, fullName: item.fullName });
          entities.set(key, current);
        }
      });
  };

  (book.writerData?.characters || []).forEach(character => {
    register('character', character.id, character.name, character.aliases);
  });
  (book.writerData?.locations || []).forEach(location => {
    register('location', location.id, location.name, location.aliases);
  });

  const issues: StoryIssue[] = [];
  entities.forEach((matches, key) => {
    if (matches.length < 2) return;
    const evidence = matches.map(match => codexSource(
      snapshot.bookKey,
      match.type,
      match.id,
      match.name,
      `${match.name}: ${match.phrase}`
    ));
    const mention = findFirstMention(snapshot, matches.map(match => match.phrase));
    if (mention) {
      evidence.push(createManuscriptSource(
        mention.chapter,
        snapshot.bookKey,
        mention.offset,
        mention.offset + mention.phrase.length
      ));
    }

    issues.push(makeIssue(
      'alias-collision',
      matches.every(match => match.fullName) ? 'high' : 'medium',
      `Shared name or alias: ${matches[0].phrase}`,
      `${matches.map(match => `${match.name} (${match.type})`).join(', ')} use the same name or alias “${key}”. Confirm that these references are unambiguous.`,
      evidence
    ));
  });

  return issues;
}

function checkTimelineOverlaps(book: EpubBook, snapshot: ManuscriptSnapshot): StoryIssue[] {
  const issues: StoryIssue[] = [];
  const characters = book.writerData?.characters || [];

  (book.writerData?.timelines || []).forEach(timeline => {
    timeline.segments.forEach(segment => {
      const events = segment.events || [];
      for (let leftIndex = 0; leftIndex < events.length; leftIndex += 1) {
        for (let rightIndex = leftIndex + 1; rightIndex < events.length; rightIndex += 1) {
          const left = events[leftIndex];
          const right = events[rightIndex];
          const sharedIds = (left.characters || []).filter(id => (right.characters || []).includes(id));
          const overlaps = left.start < right.start + right.duration
            && right.start < left.start + left.duration;
          if (!overlaps || sharedIds.length === 0) continue;

          const sharedNames = sharedIds.map(id => (
            characters.find(character => character.id === id)?.name || id
          ));
          const evidence = [
            codexSource(
              snapshot.bookKey,
              'timeline',
              timeline.id,
              `${timeline.title} / ${segment.name}`,
              `${left.title}: ${left.start}–${left.start + left.duration} ${timeline.timescale}`,
              left.id
            ),
            codexSource(
              snapshot.bookKey,
              'timeline',
              timeline.id,
              `${timeline.title} / ${segment.name}`,
              `${right.title}: ${right.start}–${right.start + right.duration} ${timeline.timescale}`,
              right.id
            ),
          ];
          const mention = findFirstMention(snapshot, sharedNames);
          if (mention) {
            evidence.push(createManuscriptSource(
              mention.chapter,
              snapshot.bookKey,
              mention.offset,
              mention.offset + mention.phrase.length
            ));
          }

          issues.push(makeIssue(
            'timeline-overlap',
            'low',
            `Possible timeline overlap: ${left.title} / ${right.title}`,
            `${sharedNames.join(', ')} linked to overlapping events in “${segment.name}”. Overlap can be intentional; review the cited timeline entries.`,
            evidence
          ));
          if (issues.length >= 50) return issues;
        }
      }
    });
  });

  return issues;
}

export function runStoryCheck(book: EpubBook, snapshot: ManuscriptSnapshot): StoryIssue[] {
  const confidenceWeight = { high: 0, medium: 1, low: 2 };
  return [
    ...checkAttributeConflicts(book, snapshot),
    ...checkAliasCollisions(book, snapshot),
    ...checkTimelineOverlaps(book, snapshot),
  ].filter(issue => issue.evidence.length > 0)
    .sort((left, right) => (
      confidenceWeight[left.confidence] - confidenceWeight[right.confidence]
      || left.title.localeCompare(right.title)
    ))
    .slice(0, 100);
}
