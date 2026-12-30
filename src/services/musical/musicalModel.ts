import {
  EpubChapter,
  MusicalAct,
  MusicalNumber,
  MusicalProjectData,
  MusicalScene,
} from '../../types/project';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nextOrder(items: Array<{ order: number }>): number {
  return items.reduce((max, item) => Math.max(max, item.order), -1) + 1;
}

function byChapterOrder(chapters: EpubChapter[]): EpubChapter[] {
  return [...chapters].sort((a, b) => a.order - b.order);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function createDefaultMusicalData(
  chapters: EpubChapter[],
  actTitle: string = 'Act I'
): MusicalProjectData {
  const actId = createId('act');
  return {
    version: 1,
    enabled: true,
    acts: [{ id: actId, title: actTitle.trim() || 'Act I', order: 0 }],
    scenes: byChapterOrder(chapters).map(chapter => ({ id: chapter.id, actId })),
    numbers: [],
  };
}

/**
 * Reconciles optional musical metadata with the manuscript's current chapters.
 * New chapters become unassigned scenes; deleted scenes detach their numbers.
 * Returns the original object when nothing changed to keep renders and saves stable.
 */
export function reconcileMusicalData(
  data: MusicalProjectData,
  chapters: EpubChapter[]
): MusicalProjectData {
  const orderedChapters = byChapterOrder(chapters);
  const chapterIds = new Set(orderedChapters.map(chapter => chapter.id));
  const actIds = new Set(data.acts.map(act => act.id));
  const previousScenes = new Map(data.scenes.map(scene => [scene.id, scene]));
  let scenesChanged = data.scenes.length !== orderedChapters.length;

  const scenes = orderedChapters.map(chapter => {
    const previous = previousScenes.get(chapter.id);
    const actId = previous?.actId !== null && previous?.actId !== undefined && actIds.has(previous.actId)
      ? previous.actId
      : null;
    if (!previous || previous.actId !== actId) {
      scenesChanged = true;
      return { id: chapter.id, actId };
    }
    return previous;
  });

  if (data.scenes.some((scene, index) => scene !== scenes[index])) {
    scenesChanged = true;
  }

  let numbersChanged = false;
  const numbers = data.numbers.map(number => {
    if (number.sceneId !== null && !chapterIds.has(number.sceneId)) {
      numbersChanged = true;
      return { ...number, sceneId: null };
    }
    return number;
  });

  if (!scenesChanged && !numbersChanged) {
    return data;
  }

  return {
    ...data,
    scenes: scenesChanged ? scenes : data.scenes,
    numbers: numbersChanged ? numbers : data.numbers,
  };
}

export function addMusicalAct(data: MusicalProjectData, title: string): MusicalProjectData {
  const trimmed = title.trim();
  if (!trimmed) return data;
  const act: MusicalAct = {
    id: createId('act'),
    title: trimmed,
    order: nextOrder(data.acts),
  };
  return { ...data, acts: [...data.acts, act] };
}

export function updateMusicalAct(
  data: MusicalProjectData,
  actId: string,
  updates: Partial<Omit<MusicalAct, 'id'>>
): MusicalProjectData {
  return {
    ...data,
    acts: data.acts.map(act => act.id === actId ? { ...act, ...updates } : act),
  };
}

export function deleteMusicalAct(data: MusicalProjectData, actId: string): MusicalProjectData {
  return {
    ...data,
    acts: data.acts.filter(act => act.id !== actId),
    scenes: data.scenes.map(scene => scene.actId === actId ? { ...scene, actId: null } : scene),
  };
}

export function assignMusicalScene(
  data: MusicalProjectData,
  sceneId: string,
  actId: string | null
): MusicalProjectData {
  if (actId !== null && !data.acts.some(act => act.id === actId)) return data;
  if (!data.scenes.some(scene => scene.id === sceneId)) return data;
  return {
    ...data,
    scenes: data.scenes.map(scene => scene.id === sceneId ? { ...scene, actId } : scene),
  };
}

export function addMusicalNumber(
  data: MusicalProjectData,
  title: string,
  sceneId: string | null = null
): MusicalProjectData {
  const trimmed = title.trim();
  if (!trimmed) return data;
  const number: MusicalNumber = {
    id: createId('number'),
    title: trimmed,
    sceneId: sceneId && data.scenes.some(scene => scene.id === sceneId) ? sceneId : null,
    order: nextOrder(data.numbers),
  };
  return { ...data, numbers: [...data.numbers, number] };
}

export function updateMusicalNumber(
  data: MusicalProjectData,
  numberId: string,
  updates: Partial<Omit<MusicalNumber, 'id'>>
): MusicalProjectData {
  const normalizedUpdates = { ...updates };
  if (
    normalizedUpdates.sceneId !== undefined &&
    normalizedUpdates.sceneId !== null &&
    !data.scenes.some(scene => scene.id === normalizedUpdates.sceneId)
  ) {
    normalizedUpdates.sceneId = null;
  }
  return {
    ...data,
    numbers: data.numbers.map(number =>
      number.id === numberId ? { ...number, ...normalizedUpdates } : number
    ),
  };
}

export function deleteMusicalNumber(data: MusicalProjectData, numberId: string): MusicalProjectData {
  return { ...data, numbers: data.numbers.filter(number => number.id !== numberId) };
}

/** Normalizes untrusted JSON from writer/musical.json and reconciles scene references. */
export function normalizeMusicalData(
  raw: unknown,
  chapters: EpubChapter[]
): MusicalProjectData | null {
  const record = asRecord(raw);
  if (!record) return null;
  if (
    !('enabled' in record) &&
    !Array.isArray(record.acts) &&
    !Array.isArray(record.scenes) &&
    !Array.isArray(record.numbers)
  ) {
    return null;
  }

  const acts: MusicalAct[] = [];
  const actIds = new Set<string>();
  const rawActs = Array.isArray(record.acts) ? record.acts : [];
  rawActs.forEach((value, index) => {
    const item = asRecord(value);
    if (!item || typeof item.id !== 'string' || !item.id || actIds.has(item.id)) return;
    actIds.add(item.id);
    acts.push({
      ...item,
      id: item.id,
      title: typeof item.title === 'string' ? item.title : `Act ${index + 1}`,
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : index,
    });
  });

  const scenes: MusicalScene[] = [];
  const sceneIds = new Set<string>();
  const rawScenes = Array.isArray(record.scenes) ? record.scenes : [];
  rawScenes.forEach(value => {
    const item = asRecord(value);
    if (!item || typeof item.id !== 'string' || !item.id || sceneIds.has(item.id)) return;
    sceneIds.add(item.id);
    scenes.push({
      ...item,
      id: item.id,
      actId: typeof item.actId === 'string' ? item.actId : null,
    });
  });

  const numbers: MusicalNumber[] = [];
  const numberIds = new Set<string>();
  const rawNumbers = Array.isArray(record.numbers) ? record.numbers : [];
  rawNumbers.forEach((value, index) => {
    const item = asRecord(value);
    if (!item || typeof item.id !== 'string' || !item.id || numberIds.has(item.id)) return;
    numberIds.add(item.id);
    numbers.push({
      ...item,
      id: item.id,
      title: typeof item.title === 'string' ? item.title : `Number ${index + 1}`,
      sceneId: typeof item.sceneId === 'string' ? item.sceneId : null,
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : index,
    });
  });

  const normalized: MusicalProjectData = {
    ...record,
    version: 1,
    enabled: record.enabled !== false,
    acts,
    scenes,
    numbers,
  };
  return reconcileMusicalData(normalized, chapters);
}
