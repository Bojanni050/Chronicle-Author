import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  env: {
    allowLocalModels: false,
    allowRemoteModels: true,
    localModelPath: '/original-models/',
    useBrowserCache: false,
    backends: { onnx: { wasm: {} as Record<string, unknown> } },
  },
  pipeline: vi.fn(),
}));

vi.mock('@huggingface/transformers', () => ({ env: mocks.env, pipeline: mocks.pipeline }));

type Engine = typeof import('../localEmbeddingEngine');

function createFakeExtractor(dimensions = 4) {
  const extractor = vi.fn(async (texts: string | string[]) => {
    const list = Array.isArray(texts) ? texts : [texts];
    return {
      data: new Float32Array(list.length * dimensions).fill(0.25),
      dims: [list.length, dimensions],
      dispose: vi.fn(),
    };
  });
  const dispose = vi.fn(async () => undefined);
  return Object.assign(extractor, { dispose });
}

async function loadEngine(): Promise<Engine> {
  vi.resetModules();
  return import('../localEmbeddingEngine');
}

describe('local embedding engine load generations', () => {
  let engine: Engine | null = null;

  beforeEach(() => {
    mocks.pipeline.mockReset();
    mocks.env.allowLocalModels = false;
    mocks.env.allowRemoteModels = true;
    mocks.env.localModelPath = '/original-models/';
  });

  afterEach(async () => {
    await engine?.unloadLocalEmbeddingModel();
    engine = null;
  });

  it('aborts a pending load on unload without reporting ready or error', async () => {
    engine = await loadEngine();
    const staleExtractor = createFakeExtractor();
    let resolvePipeline: (value: unknown) => void = () => undefined;
    mocks.pipeline.mockImplementation(() => new Promise(resolve => {
      resolvePipeline = resolve;
    }));

    const statuses: string[] = [];
    const pending = engine.ensureLocalEmbeddingModel('test/model', {
      onStatus: status => { statuses.push(status.state); },
    });
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });

    await vi.waitFor(() => expect(mocks.pipeline).toHaveBeenCalled());
    await engine.unloadLocalEmbeddingModel();
    resolvePipeline(staleExtractor);

    await rejection;
    expect(statuses).toContain('loading');
    expect(statuses).not.toContain('ready');
    expect(statuses).not.toContain('error');
    expect(engine.isLocalEmbeddingModelLoaded()).toBe(false);
    expect(staleExtractor.dispose).toHaveBeenCalledTimes(1);
  });

  it('loads a fresh generation after unload and embeds with E5 prefixes', async () => {
    engine = await loadEngine();
    const extractor = createFakeExtractor(4);
    mocks.pipeline.mockResolvedValue(extractor);

    const status = await engine.ensureLocalEmbeddingModel('test/model', { allowDownload: true });
    expect(status.state).toBe('ready');
    expect(status.device).toBe('wasm');
    expect(engine.isLocalEmbeddingModelLoaded()).toBe(true);

    const vectors = await engine.embedTexts(['hello', 'world'], 'passage', { allowDownload: true });
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(4);
    expect(extractor).toHaveBeenCalledWith(
      ['passage: hello', 'passage: world'],
      { pooling: 'mean', normalize: true },
    );

    await engine.unloadLocalEmbeddingModel();
    expect(engine.isLocalEmbeddingModelLoaded()).toBe(false);
    expect(extractor.dispose).toHaveBeenCalledTimes(1);
  });

  it('restores the transformers env and only uses local files without download permission', async () => {
    engine = await loadEngine();
    mocks.pipeline.mockResolvedValue(createFakeExtractor());

    await engine.ensureLocalEmbeddingModel('test/model', { allowDownload: false });

    expect(mocks.pipeline).toHaveBeenCalledWith(
      'feature-extraction',
      'test/model',
      expect.objectContaining({ local_files_only: true }),
    );
    expect(mocks.env.allowLocalModels).toBe(false);
    expect(mocks.env.allowRemoteModels).toBe(true);
    expect(mocks.env.localModelPath).toBe('/original-models/');
  });
});
