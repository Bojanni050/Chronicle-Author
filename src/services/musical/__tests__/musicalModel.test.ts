import { describe, expect, it } from 'vitest';
import { EpubChapter } from '../../../types/project';
import {
  addMusicalAct,
  addMusicalNumber,
  assignMusicalScene,
  createDefaultMusicalData,
  deleteMusicalAct,
  normalizeMusicalData,
  reconcileMusicalData,
} from '../musicalModel';

function chapter(id: string, order: number): EpubChapter {
  return {
    id,
    href: `Text/${id}.xhtml`,
    fullPath: `OEBPS/Text/${id}.xhtml`,
    title: `Chapter ${id}`,
    content: '<p>Scene text</p>',
    originalXhtml: '<html><body><p>Scene text</p></body></html>',
    order,
    wordCount: 2,
  };
}

describe('musicalModel', () => {
  it('creates an enabled default with ordered chapter scenes in one act', () => {
    const chapters = [chapter('b', 1), chapter('a', 0)];
    const data = createDefaultMusicalData(chapters, 'Act I');

    expect(data.enabled).toBe(true);
    expect(data.acts).toHaveLength(1);
    expect(data.scenes.map(scene => scene.id)).toEqual(['a', 'b']);
    expect(data.scenes.every(scene => scene.actId === data.acts[0].id)).toBe(true);
    expect(data.numbers).toEqual([]);
  });

  it('returns the identical object when reconciliation has no work', () => {
    const chapters = [chapter('a', 0), chapter('b', 1)];
    const data = createDefaultMusicalData(chapters);

    expect(reconcileMusicalData(data, chapters)).toBe(data);
    expect(reconcileMusicalData(data, [chapters[1], chapters[0]])).toBe(data);
  });

  it('adds new chapters as unassigned scenes and detaches numbers from deleted scenes', () => {
    const initialChapters = [chapter('a', 0), chapter('b', 1)];
    const initial = createDefaultMusicalData(initialChapters);
    const withNumber = addMusicalNumber(initial, 'Opening', 'a');
    const withAddedChapter = reconcileMusicalData(withNumber, [
      ...initialChapters,
      chapter('c', 2),
    ]);

    expect(withAddedChapter.scenes.find(scene => scene.id === 'c')?.actId).toBeNull();

    const afterDelete = reconcileMusicalData(withAddedChapter, [
      chapter('b', 0),
      chapter('c', 1),
    ]);
    expect(afterDelete.scenes.some(scene => scene.id === 'a')).toBe(false);
    expect(afterDelete.numbers).toHaveLength(1);
    expect(afterDelete.numbers[0]).toMatchObject({ title: 'Opening', sceneId: null });
  });

  it('keeps scenes and numbers when an act is deleted, but unassigns its scenes', () => {
    const chapters = [chapter('a', 0)];
    const initial = createDefaultMusicalData(chapters);
    const firstActId = initial.acts[0].id;
    const withSecondAct = addMusicalAct(initial, 'Act II');
    const secondActId = withSecondAct.acts[1].id;
    const reassigned = assignMusicalScene(withSecondAct, 'a', secondActId);
    const withNumber = addMusicalNumber(reassigned, 'Finale', 'a');

    const afterDelete = deleteMusicalAct(withNumber, secondActId);
    expect(afterDelete.acts.map(act => act.id)).toEqual([firstActId]);
    expect(afterDelete.scenes[0].actId).toBeNull();
    expect(afterDelete.numbers[0].sceneId).toBe('a');
    expect(assignMusicalScene(afterDelete, 'a', 'missing-act')).toBe(afterDelete);
  });

  it('normalizes untrusted JSON, drops stale references, and restores missing chapter scenes', () => {
    const normalized = normalizeMusicalData({
      enabled: true,
      acts: [{ id: 'act-1', title: 'One' }],
      scenes: [
        { id: 'a', actId: 'missing-act' },
        { id: 'deleted', actId: 'act-1' },
      ],
      numbers: [{ id: 'number-1', title: 'Song', sceneId: 'deleted' }],
    }, [chapter('a', 0), chapter('b', 1)]);

    expect(normalized?.scenes).toEqual([
      { id: 'a', actId: null },
      { id: 'b', actId: null },
    ]);
    expect(normalized?.numbers[0].sceneId).toBeNull();
    expect(normalizeMusicalData({}, [chapter('a', 0)])).toBeNull();
    expect(normalizeMusicalData(null, [chapter('a', 0)])).toBeNull();
  });

  it('ignores blank names and invalid scene links without creating orphan data', () => {
    const initial = createDefaultMusicalData([chapter('a', 0)]);

    expect(addMusicalAct(initial, '   ')).toBe(initial);
    expect(addMusicalNumber(initial, '   ')).toBe(initial);
    expect(addMusicalNumber(initial, 'Song', 'missing-scene').numbers[0].sceneId).toBeNull();
  });
});
