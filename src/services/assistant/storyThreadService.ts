import type { CharacterProfile, EpubBook } from '../../types/project';
import type {
  ManuscriptBlock,
  ManuscriptChapterSnapshot,
  ManuscriptSnapshot,
  SourceRef,
  StoryThreadAnalysis,
  StoryThreadAnalysisOptions,
  StoryThreadFinding,
  StoryThreadKind,
} from '../../types/assistant';
import {
  createManuscriptSource,
  findPhraseOffset,
} from './manuscriptSnapshotService';
import { hashText, normalizeWhitespace } from './textUtils';

export const STORY_THREAD_RULE_PACK_VERSION = '1.0.0';
export const DEFAULT_ABSENCE_CHAPTER_THRESHOLD = 3;

interface SentenceSegment {
  text: string;
  start: number;
  end: number;
}

interface Mention {
  chapter: ManuscriptChapterSnapshot;
  chapterIndex: number;
  offset: number;
  phrase: string;
  source: SourceRef;
}

interface CharacterPhrases {
  character: CharacterProfile;
  phrases: string[];
}

interface AbsenceGap {
  startIndex: number;
  endIndex: number;
  before: Mention;
  after: Mention | null;
}

const PROMISE_PATTERN = /(?:\b(?:promised|promise|vowed|vow|swore|swear|pledged|pledge|beloofde|beloof|zwoer|gezworen|prometeu|prometido|promessa|jurou|promis|jurat|jurământ)\b)/iu;
const FUTURE_PATTERN = /(?:\b(?:will|would|going\s+to|plans?\s+to|planned\s+to|intends?\s+to|hopes?\s+to|zal|zulle?n|zou|zouden|vai|irão|va\s+a|intenciona|va\s+prometer|va\s+face|intenționează|intenţionează)\b)/iu;
const COMPLETION_PATTERN = /(?:\b(?:finally|eventually|at\s+last|ultimately|after\s+all|eindelijk|uiteindelijk|afgelopen|finalmente|în\s+final|in\s+final)\b)/iu;
const EXPLICIT_PAYOFF_PATTERN = /(?:\b(?:fulfilled|kept\s+(?:her|his|their)\s+promise|promise\s+kept|resolved|paid\s+off|payoff|reunion|confronted|confrontation|eindelijk\s+terug|promessa\s+adempita|promisiune\s+îndeplinită)\b)/iu;

// These are deliberately lexical signals. They are not a claim that a
// language model understands the narrative or that a thread is unresolved.
const ACTION_PHRASES: Record<string, string[]> = {
  return: [
    'return', 'returns', 'returned', 'returning', 'come back', 'comes back',
    'came back', 'coming back', 'terugkeren', 'terugkeerde', 'terugkomen',
    'terugkwam', 'terug', 'voltar', 'voltou', 'retornar', 'retornou',
    'înapoi', 'inapoi', 'retour', 'retourné',
  ],
  repay: [
    'repay', 'repays', 'repaid', 'pay back', 'paid back', 'paying back',
    'terugbetalen', 'terugbetaalde', 'reembolsar', 'reembolsou', 'rambursa',
  ],
  reveal: [
    'reveal', 'reveals', 'revealed', 'tell', 'tells', 'told', 'explain',
    'explains', 'explained', 'answer', 'answers', 'answered', 'open', 'opens',
    'opened', 'read', 'reads', 'onthullen', 'onthulde', 'vertellen', 'vertelde',
    'revelar', 'revelou', 'explicar', 'explicou', 'dezvălui',
  ],
  protect: [
    'protect', 'protects', 'protected', 'protecting', 'beschermen',
    'beschermde', 'proteger', 'protegeu', 'proteja',
  ],
  avenge: [
    'avenge', 'avenges', 'avenged', 'wreak vengeance', 'wreaking vengeance',
    'wraak', 'wreken', 'vingar', 'vingou', 'răzbuna',
  ],
  escape: [
    'escape', 'escapes', 'escaped', 'escaping', 'ontsnappen', 'ontsnapte',
    'fugir', 'fugiu', 'evada', 'a evadat',
  ],
  find: [
    'find', 'finds', 'found', 'finding', 'locate', 'located', 'vinden',
    'vond', 'encontrar', 'encontrou', 'găsi', 'a găsit',
  ],
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this',
  'these', 'those', 'there', 'here', 'when', 'where', 'while', 'with', 'without',
  'from', 'into', 'onto', 'over', 'under', 'after', 'before', 'during', 'through',
  'about', 'again', 'against', 'because', 'been', 'being', 'could', 'would',
  'should', 'will', 'shall', 'may', 'might', 'must', 'can', 'could', 'did',
  'does', 'doing', 'done', 'had', 'has', 'have', 'having', 'was', 'were',
  'is', 'are', 'am', 'be', 'to', 'of', 'in', 'on', 'at', 'by', 'for', 'as',
  'he', 'she', 'they', 'them', 'their', 'his', 'her', 'hers', 'him', 'it',
  'its', 'we', 'us', 'our', 'you', 'your', 'i', 'me', 'my', 'mine', 'one',
  'someone', 'something', 'anyone', 'anything', 'everyone', 'everything',
  'not', 'no', 'nor', 'so', 'too', 'very', 'just', 'still', 'already', 'yet',
  'de', 'het', 'een', 'en', 'of', 'maar', 'dat', 'die', 'deze', 'dit', 'er',
  'aan', 'van', 'voor', 'met', 'zonder', 'naar', 'uit', 'over', 'onder',
  'hij', 'zij', 'ze', 'hem', 'haar', 'hun', 'wij', 'ons', 'jij', 'je', 'ik',
  'nicht', 'nie', 'ook', 'al', 'nog', 'zou', 'zal', 'zullen', 'worden',
  'o', 'a', 'os', 'as', 'um', 'uma', 'e', 'ou', 'mas', 'que', 'se', 'ao',
  'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para',
  'com', 'sem', 'ele', 'ela', 'eles', 'elas', 'seu', 'sua', 'seus', 'suas',
  'nós', 'vos', 'eu', 'tu', 'não', 'nao', 'já', 'ainda', 'vai', 'vão',
  'un', 'o', 'o', 'și', 'si', 'sau', 'dar', 'ca', 'ce', 'care', 'din',
  'pentru', 'cu', 'fără', 'fara', 'la', 'pe', 'în', 'in', 'el', 'ea',
  'ei', 'ele', 'lor', 'lui', 'seu', 'sa', 'său', 'sa\u0306', 'nu', 'am',
  'promised', 'promise', 'vowed', 'vow', 'swore', 'swear', 'pledged', 'pledge',
  'beloofde', 'beloof', 'zwoer', 'gezworen', 'prometeu', 'prometido',
  'promessa', 'jurou', 'promis', 'jurat', 'jurământ',
]);

const ACTION_WORDS = new Set(
  Object.values(ACTION_PHRASES)
    .flatMap(phrases => phrases.flatMap(phrase => phrase.split(/\s+/)))
    .map(word => word.toLocaleLowerCase()),
);

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function splitAliases(value?: string): string[] {
  return (value || '')
    .split(/[,;\n]/)
    .map(alias => normalizeWhitespace(alias))
    .filter(alias => alias.length >= 2);
}

function sentenceSegments(text: string): SentenceSegment[] {
  const segments: SentenceSegment[] = [];
  const pattern = /[^.!?]+[.!?]*/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    const leading = raw.length - raw.trimStart().length;
    const trailing = raw.length - raw.trimEnd().length;
    const start = match.index + leading;
    const end = match.index + raw.length - trailing;
    if (end > start) segments.push({ text: text.slice(start, end), start, end });
  }

  return segments;
}

function findAction(text: string): string | null {
  for (const [action, phrases] of Object.entries(ACTION_PHRASES)) {
    if (phrases.some(phrase => findPhraseOffset(text, phrase) >= 0)) return action;
  }
  return null;
}

function extractAnchors(text: string): string[] {
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || [];
  return unique(words
    .map(word => normalizeWhitespace(word).toLocaleLowerCase())
    .filter(word => (
      word.length >= 3
      && !STOP_WORDS.has(word)
      && !ACTION_WORDS.has(word)
      && !PROMISE_PATTERN.test(word)
    )));
}

function sourceForSentence(
  snapshot: ManuscriptSnapshot,
  chapter: ManuscriptChapterSnapshot,
  block: ManuscriptBlock,
  sentence: SentenceSegment
): SourceRef {
  return createManuscriptSource(
    chapter,
    snapshot.bookKey,
    block.startOffset + sentence.start,
    block.startOffset + sentence.end,
    block.blockIndex
  );
}

function sourceForMention(
  snapshot: ManuscriptSnapshot,
  chapter: ManuscriptChapterSnapshot,
  offset: number,
  phrase: string
): SourceRef {
  const block = chapter.blocks.find(candidate => (
    offset >= candidate.startOffset && offset <= candidate.endOffset
  )) || chapter.blocks[0];
  if (block) {
    const relativeOffset = offset - block.startOffset;
    const sentence = sentenceSegments(block.text).find(candidate => (
      relativeOffset >= candidate.start && relativeOffset <= candidate.end
    ));
    if (sentence) return sourceForSentence(snapshot, chapter, block, sentence);
  }
  return createManuscriptSource(
    chapter,
    snapshot.bookKey,
    offset,
    offset + phrase.length,
    block?.blockIndex ?? 0
  );
}

function codexCharacterSource(snapshot: ManuscriptSnapshot, character: CharacterProfile): SourceRef {
  const quote = normalizeWhitespace([
    character.oneLineSummary,
    character.appearance,
    character.personality,
    character.motivation,
    character.backstory,
    character.notes,
    character.name,
  ].filter(Boolean).join('\n')).slice(0, 500) || character.name;
  return {
    sourceType: 'codex',
    bookKey: snapshot.bookKey,
    entityId: character.id,
    label: character.name,
    quote,
  };
}

function makeFinding(
  snapshot: ManuscriptSnapshot,
  kind: StoryThreadKind,
  identity: string,
  confidence: StoryThreadFinding['confidence'],
  title: string,
  description: string,
  evidence: SourceRef[],
  commentTarget: StoryThreadFinding['commentTarget']
): StoryThreadFinding {
  return {
    id: `thread-${hashText(`${kind}|${snapshot.bookKey}|${identity}`)}`,
    kind,
    rulePackVersion: STORY_THREAD_RULE_PACK_VERSION,
    bookKey: snapshot.bookKey,
    manuscriptFingerprint: snapshot.fingerprint,
    confidence,
    title,
    description,
    evidence: evidence.filter(source => normalizeWhitespace(source.quote).length > 0),
    commentTarget,
  };
}

function hasLaterPayoff(
  snapshot: ManuscriptSnapshot,
  chapterIndex: number,
  action: string | null,
  anchors: string[]
): boolean {
  for (let laterIndex = chapterIndex + 1; laterIndex < snapshot.chapters.length; laterIndex += 1) {
    const chapter = snapshot.chapters[laterIndex];
    for (const block of chapter.blocks) {
      for (const sentence of sentenceSegments(block.text)) {
        const laterAction = findAction(sentence.text);
        const explicitPayoff = EXPLICIT_PAYOFF_PATTERN.test(sentence.text);
        if (!laterAction && !explicitPayoff) continue;
        if (FUTURE_PATTERN.test(sentence.text) && !COMPLETION_PATTERN.test(sentence.text)) continue;

        const laterAnchors = new Set(extractAnchors(sentence.text));
        const overlap = anchors.filter(anchor => laterAnchors.has(anchor));
        const sameAction = Boolean(action && laterAction === action);
        const enoughOverlap = overlap.length >= Math.min(2, anchors.length);
        const relatedPayoff = Boolean(laterAction) && overlap.length >= 2;

        if ((sameAction && overlap.length > 0) || (explicitPayoff && enoughOverlap) || relatedPayoff) {
          return true;
        }
      }
    }
  }

  return false;
}

function findOpenPromises(snapshot: ManuscriptSnapshot): StoryThreadFinding[] {
  const findings: StoryThreadFinding[] = [];

  snapshot.chapters.forEach((chapter, chapterIndex) => {
    // A promise in the final chapter has no later chapter in which this
    // deterministic check could look for a payoff.
    if (chapterIndex >= snapshot.chapters.length - 1) return;

    chapter.blocks.forEach(block => {
      sentenceSegments(block.text).forEach(sentence => {
        if (EXPLICIT_PAYOFF_PATTERN.test(sentence.text) || !PROMISE_PATTERN.test(sentence.text)) return;
        const anchors = extractAnchors(sentence.text);
        if (anchors.length === 0) return;
        const action = findAction(sentence.text);
        if (hasLaterPayoff(snapshot, chapterIndex, action, anchors)) return;

        const source = sourceForSentence(snapshot, chapter, block, sentence);
        const anchorLabel = anchors.slice(0, 4).join(', ');
        const actionLabel = action ? ` (${action})` : '';
        const title = `Possible open promise: ${anchorLabel}`;
        const description = `Setup or promise language in “${chapter.title}” may point to a later ${action || 'development'} involving ${anchorLabel}. No matching later payoff was detected. This is a review candidate, not proof of an unresolved thread.`;
        const suggestedComment = `Review possible open promise${actionLabel}: ${sentence.text}`;
        const identity = [
          chapter.id,
          block.blockIndex,
          sentence.start,
          action || 'generic',
          [...anchors].sort().join('+'),
        ].join('|');

        findings.push(makeFinding(
          snapshot,
          'open-promise',
          identity,
          action && anchors.length >= 2 ? 'medium' : 'low',
          title,
          description,
          [source],
          {
            chapterId: chapter.id,
            selectedText: sentence.text.trim(),
            suggestedComment: suggestedComment.slice(0, 1200),
            source,
          }
        ));
      });
    });
  });

  return findings;
}

function getCharacterPhrases(characters: CharacterProfile[]): CharacterPhrases[] {
  const candidates = characters.map(character => {
    const fullName = normalizeWhitespace(character.name);
    const parts = fullName
      .split(/[^\p{L}\p{N}]+/u)
      .map(part => normalizeWhitespace(part))
      .filter(part => part.length >= 3 && !STOP_WORDS.has(part.toLocaleLowerCase()));
    const phrases = unique([fullName, ...splitAliases(character.aliases), ...parts])
      .filter(phrase => phrase.length >= 2);
    return { character, phrases };
  });
  const owners = new Map<string, Set<string>>();

  candidates.forEach(({ character, phrases }) => {
    phrases.forEach(phrase => {
      const key = phrase.toLocaleLowerCase();
      const characterOwners = owners.get(key) || new Set<string>();
      characterOwners.add(character.id);
      owners.set(key, characterOwners);
    });
  });

  return candidates.map(({ character, phrases }) => ({
    character,
    // Ambiguous names and aliases are excluded rather than attributed to one
    // character. This is intentionally conservative for shared surnames.
    phrases: phrases.filter(phrase => owners.get(phrase.toLocaleLowerCase())?.size === 1),
  }));
}

function findMention(
  snapshot: ManuscriptSnapshot,
  chapter: ManuscriptChapterSnapshot,
  chapterIndex: number,
  phrases: string[]
): Mention | null {
  let best: { offset: number; phrase: string } | null = null;
  const narrativeBlocks = chapter.blocks.filter(block => (
    !block.tagName || !/^h[1-6]$/.test(block.tagName)
  ));

  narrativeBlocks.forEach(block => {
    phrases.forEach(phrase => {
      const relativeOffset = findPhraseOffset(block.text, phrase);
      if (relativeOffset < 0) return;
      const offset = block.startOffset + relativeOffset;
      if (!best || offset < best.offset || (offset === best.offset && phrase.length > best.phrase.length)) {
        best = { offset, phrase };
      }
    });
  });

  if (!best) return null;
  const match = best as { offset: number; phrase: string };
  return {
    chapter,
    chapterIndex,
    offset: match.offset,
    phrase: match.phrase,
    source: sourceForMention(snapshot, chapter, match.offset, match.phrase),
  };
}

function longestAbsenceGap(
  mentions: Array<Mention | null>,
  threshold: number
): AbsenceGap | null {
  const firstMentionIndex = mentions.findIndex(Boolean);
  if (firstMentionIndex < 0) return null;

  let best: AbsenceGap | null = null;
  let runStart: number | null = null;

  for (let index = firstMentionIndex + 1; index <= mentions.length; index += 1) {
    const mention = index < mentions.length ? mentions[index] : null;
    if (!mention && runStart === null && index < mentions.length) runStart = index;

    if ((mention || index === mentions.length) && runStart !== null) {
      const endIndex = mention ? index - 1 : mentions.length - 1;
      const length = endIndex - runStart + 1;
      let before: Mention | null = null;
      for (let beforeIndex = runStart - 1; beforeIndex >= 0; beforeIndex -= 1) {
        if (mentions[beforeIndex]) {
          before = mentions[beforeIndex];
          break;
        }
      }

      if (before && length >= threshold && (!best || length > best.endIndex - best.startIndex + 1)) {
        best = {
          startIndex: runStart,
          endIndex,
          before,
          after: mention || null,
        };
      }
      runStart = null;
    }
  }

  return best;
}

function findCharacterAbsences(
  book: EpubBook,
  snapshot: ManuscriptSnapshot,
  threshold: number
): StoryThreadFinding[] {
  const findings: StoryThreadFinding[] = [];
  const characters = getCharacterPhrases(book.writerData?.characters || []);

  characters.forEach(({ character, phrases }) => {
    if (phrases.length === 0) return;
    const mentions = snapshot.chapters.map((chapter, chapterIndex) => (
      findMention(snapshot, chapter, chapterIndex, phrases)
    ));
    const gap = longestAbsenceGap(mentions, threshold);
    if (!gap) return;

    const absentChapters = snapshot.chapters.slice(gap.startIndex, gap.endIndex + 1);
    const chapterLabel = absentChapters.map(chapter => chapter.title).join(', ');
    const source = codexCharacterSource(snapshot, character);
    const evidence = [source, gap.before.source, gap.after?.source].filter(
      (item): item is SourceRef => Boolean(item)
    );
    const timing = gap.after ? 'between two appearances' : 'after the last detected appearance';
    const title = `Possible character absence: ${character.name}`;
    const description = `${character.name} has no unique name or alias match in ${absentChapters.length} consecutive chapter${absentChapters.length === 1 ? '' : 's'} (${chapterLabel}), ${timing}. Pronouns or an intentional off-page interval may explain this; review the passages before changing anything.`;
    const suggestedComment = `Review possible character absence for ${character.name}: no unique name/alias match in ${chapterLabel}. Check whether this interval is intentional.`;
    const identity = [character.id, snapshot.chapters[gap.startIndex].id, snapshot.chapters[gap.endIndex].id].join('|');

    findings.push(makeFinding(
      snapshot,
      'character-absence',
      identity,
      'low',
      title,
      description,
      evidence,
      {
        chapterId: gap.before.chapter.id,
        selectedText: gap.before.source.quote,
        suggestedComment: suggestedComment.slice(0, 1200),
        source: gap.before.source,
      }
    ));
  });

  return findings;
}

/**
 * Run local, deterministic thread candidates against a fresh snapshot.
 * Neither the book nor the snapshot is mutated; accepting a finding is a
 * separate UI action using Chronicle's existing comment action.
 */
export function runStoryThreadAnalysis(
  book: EpubBook,
  snapshot: ManuscriptSnapshot,
  options: StoryThreadAnalysisOptions = {}
): StoryThreadAnalysis {
  const requestedThreshold = options.absenceChapterThreshold ?? DEFAULT_ABSENCE_CHAPTER_THRESHOLD;
  const threshold = Number.isFinite(requestedThreshold)
    ? Math.max(1, Math.floor(requestedThreshold))
    : DEFAULT_ABSENCE_CHAPTER_THRESHOLD;
  const findings = [
    ...findOpenPromises(snapshot),
    ...findCharacterAbsences(book, snapshot, threshold),
  ].sort((left, right) => {
    const leftOrder = left.commentTarget.chapterId;
    const rightOrder = right.commentTarget.chapterId;
    const leftChapter = snapshot.chapters.find(chapter => chapter.id === leftOrder)?.order ?? 0;
    const rightChapter = snapshot.chapters.find(chapter => chapter.id === rightOrder)?.order ?? 0;
    return leftChapter - rightChapter || left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id);
  });

  return {
    bookKey: snapshot.bookKey,
    manuscriptFingerprint: snapshot.fingerprint,
    rulePackVersion: STORY_THREAD_RULE_PACK_VERSION,
    findings,
  };
}

export function createStoryThreadCommentId(finding: Pick<StoryThreadFinding, 'id'>): string {
  return `assistant-${finding.id}`;
}
