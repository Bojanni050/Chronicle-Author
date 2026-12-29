import type {
  AssistantSearchOptions,
  AssistantSearchResult,
  ManuscriptChunk,
  ManuscriptSnapshot,
} from '../../types/assistant';
import { chunkManuscriptSnapshot } from './manuscriptChunker';
import { findPhraseOffset } from './manuscriptSnapshotService';
import { cosineSimilarity, createExcerpt, normalizeWhitespace, tokenizeWords } from './textUtils';

const SEARCH_STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'at', 'be', 'by', 'chapter', 'do', 'does', 'first', 'for', 'from',
  'how', 'in', 'is', 'it', 'mentioned', 'of', 'on', 'or', 'scene', 'scenes', 'that', 'the',
  'this', 'to', 'was', 'what', 'when', 'where', 'which', 'who', 'with',
  'aan', 'dat', 'de', 'den', 'der', 'des', 'die', 'dit', 'een', 'eerst', 'genoemd', 'haar',
  'het', 'hoe', 'hoofdstuk', 'in', 'met', 'naar', 'van', 'wordt', 'worden', 'wat', 'waar',
  'wanneer', 'welke', 'wie', 'zijn',
  'a', 'as', 'com', 'cited', 'da', 'de', 'do', 'dos', 'e', 'em', 'entre', 'foi', 'mencionada',
  'na', 'no', 'nas', 'nos', 'o', 'onde', 'os', 'para', 'por', 'primeiro', 'quem', 'quando',
  'se', 'um', 'uma',
  'ca', 'care', 'ce', 'ci', 'cum', 'când', 'de', 'despre', 'în', 'la', 'menționat', 'pe',
  'pentru', 'primul', 'sa', 'si', 'un', 'unde',
]);

interface LexicalMatch {
  score: number;
  matchedTerms: string[];
}

function lexicalMatch(chunk: ManuscriptChunk, query: string): LexicalMatch {
  const normalizedText = chunk.text.toLocaleLowerCase();
  const tokens = tokenizeWords(chunk.text);
  const tokenSet = new Set(tokens);
  const queryTokens = tokenizeWords(query);
  const meaningfulTerms = [...new Set(queryTokens.filter(term => (
    term.length > 1 && !SEARCH_STOPWORDS.has(term)
  )))];
  const terms = meaningfulTerms.length > 0 ? meaningfulTerms : [...new Set(queryTokens)];
  if (terms.length === 0) return { score: 0, matchedTerms: [] };

  const matchedTerms = terms.filter(term => tokenSet.has(term));
  if (matchedTerms.length === 0) return { score: 0, matchedTerms: [] };

  const coverage = matchedTerms.length / terms.length;
  const frequency = matchedTerms.reduce((total, term) => (
    total + tokens.reduce((count, token) => count + (token === term ? 1 : 0), 0)
  ), 0);
  const normalizedQuery = normalizeWhitespace(query).toLocaleLowerCase();
  const exactPhrase = normalizedQuery.length > 2 && normalizedText.includes(normalizedQuery);
  const completeCoverage = matchedTerms.length === terms.length ? 8 : 0;

  return {
    score: coverage * 20 + Math.min(frequency, 12) * 0.5 + completeCoverage + (exactPhrase ? 25 : 0),
    matchedTerms,
  };
}

function compareRelevance(left: AssistantSearchResult, right: AssistantSearchResult): number {
  return right.score - left.score
    || left.chunk.chapterOrder - right.chunk.chapterOrder
    || left.chunk.startOffset - right.chunk.startOffset;
}

function compareManuscriptOrder(left: AssistantSearchResult, right: AssistantSearchResult): number {
  return left.chunk.chapterOrder - right.chunk.chapterOrder
    || left.chunk.startOffset - right.chunk.startOffset
    || right.score - left.score;
}

export function searchChunkCollection(
  chunks: ManuscriptChunk[],
  query: string,
  options: AssistantSearchOptions = {}
): AssistantSearchResult[] {
  if (!normalizeWhitespace(query)) return [];
  const limit = Math.max(1, options.limit ?? 20);

  const results = chunks.flatMap(chunk => {
    const match = lexicalMatch(chunk, query);
    if (match.score <= 0) return [];
    const firstOffset = match.matchedTerms.reduce((earliest, term) => {
      const offset = findPhraseOffset(chunk.text, term);
      return offset >= 0 ? Math.min(earliest, offset) : earliest;
    }, chunk.text.length);

    return [{
      chunk,
      score: match.score,
      lexicalScore: match.score,
      matchedTerms: match.matchedTerms,
      excerpt: createExcerpt(
        chunk.text,
        firstOffset,
        firstOffset + (match.matchedTerms[0]?.length || 0),
        150
      ),
    }];
  });

  results.sort(options.order === 'manuscript' ? compareManuscriptOrder : compareRelevance);
  return results.slice(0, limit);
}

export function searchManuscript(
  snapshot: ManuscriptSnapshot,
  query: string,
  options: AssistantSearchOptions = {}
): AssistantSearchResult[] {
  return searchChunkCollection(chunkManuscriptSnapshot(snapshot), query, options);
}

export function rankHybridChunkCollection(
  chunks: ManuscriptChunk[],
  vectors: Float32Array[],
  queryVector: Float32Array,
  query: string,
  options: AssistantSearchOptions = {}
): AssistantSearchResult[] {
  if (chunks.length !== vectors.length) throw new Error('Every chunk needs exactly one embedding vector');
  const lexicalResults = searchChunkCollection(chunks, query, { limit: chunks.length });
  const lexicalByChunk = new Map(lexicalResults.map(result => [result.chunk.id, result]));
  const semanticScores = chunks.map((_chunk, index) => cosineSimilarity(queryVector, vectors[index]));
  const highestSemanticScore = Math.max(0, ...semanticScores);
  const semanticThreshold = Math.max(0.25, highestSemanticScore - 0.08);

  const results = chunks.flatMap((chunk, index) => {
    const semanticScore = semanticScores[index];
    const lexical = lexicalByChunk.get(chunk.id);
    if (!lexical && semanticScore < semanticThreshold) return [];

    return [{
      chunk,
      lexicalScore: lexical?.lexicalScore || 0,
      semanticScore,
      score: (lexical?.score || 0) + Math.max(0, semanticScore) * 30,
      matchedTerms: lexical?.matchedTerms || [],
      excerpt: lexical?.excerpt || createExcerpt(chunk.text, 0, Math.min(280, chunk.text.length), 60),
    }];
  });

  results.sort(options.order === 'manuscript' ? compareManuscriptOrder : compareRelevance);
  return results.slice(0, Math.max(1, options.limit ?? 20));
}
