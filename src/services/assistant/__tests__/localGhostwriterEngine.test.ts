import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GhostwriterMessage } from '../../../types/assistant';
import { GHOSTWRITER_MODEL_DTYPE, GHOSTWRITER_MODEL_REVISION } from '../ghostwriterConfig';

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

type Engine = typeof import('../localGhostwriterEngine');

const messages: GhostwriterMessage[] = [
  { role: 'system', content: 'Write plainly.' },
  { role: 'user', content: 'Continue the scene.' },
];

function createFakeGenerator() {
  const generator = vi.fn(async () => [{
    generated_text: [{ role: 'assistant', content: 'Generated prose.' }],
  }]);
  const dispose = vi.fn(async () => undefined);
  return Object.assign(generator, { dispose });
}

async function loadEngine(): Promise<Engine> {
  vi.resetModules();
  return import('../localGhostwriterEngine');
}

describe('local ghostwriter engine', () => {
  let engine: Engine | null = null;

  beforeEach(() => {
    mocks.pipeline.mockReset();
    mocks.env.allowLocalModels = false;
    mocks.env.allowRemoteModels = true;
    mocks.env.localModelPath = '/original-models/';
    mocks.env.useBrowserCache = false;
  });

  afterEach(async () => {
    await engine?.unloadLocalGhostwriterModel();
    engine = null;
  });

  it('generates without download permission and uses the pinned text-generation configuration', async () => {
    engine = await loadEngine();
    const generator = createFakeGenerator();
    mocks.pipeline.mockResolvedValue(generator);

    const text = await engine.generateGhostwriterText(messages, { modelId: 'test/model' });

    expect(text).toBe('Generated prose.');
    expect(mocks.pipeline).toHaveBeenCalledWith(
      'text-generation',
      'test/model',
      expect.objectContaining({
        revision: GHOSTWRITER_MODEL_REVISION,
        dtype: GHOSTWRITER_MODEL_DTYPE,
        local_files_only: true,
      })
    );
    expect(generator).toHaveBeenCalledWith(messages, expect.objectContaining({
      max_new_tokens: 160,
      do_sample: true,
    }));
    expect(mocks.env.allowLocalModels).toBe(false);
    expect(mocks.env.allowRemoteModels).toBe(true);
    expect(mocks.env.localModelPath).toBe('/original-models/');
  });

  it('allows model files only through the explicit ensure download option', async () => {
    engine = await loadEngine();
    mocks.pipeline.mockResolvedValue(createFakeGenerator());

    await engine.ensureLocalGhostwriterModel('test/model', { allowDownload: true });

    expect(mocks.pipeline).toHaveBeenCalledWith(
      'text-generation',
      'test/model',
      expect.objectContaining({ local_files_only: false })
    );
  });

  it('aborts a stale load on unload and disposes the stale generator', async () => {
    engine = await loadEngine();
    const staleGenerator = createFakeGenerator();
    let resolvePipeline: (value: unknown) => void = () => undefined;
    mocks.pipeline.mockImplementation(() => new Promise(resolve => {
      resolvePipeline = resolve;
    }));
    const statuses: string[] = [];
    const pending = engine.ensureLocalGhostwriterModel('test/model', {
      onStatus: status => { statuses.push(status.state); },
    });
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(mocks.pipeline).toHaveBeenCalled());

    await engine.unloadLocalGhostwriterModel();
    resolvePipeline(staleGenerator);

    await rejection;
    expect(statuses).toContain('loading');
    expect(statuses).not.toContain('ready');
    expect(statuses).not.toContain('error');
    expect(engine.isLocalGhostwriterModelLoaded()).toBe(false);
    expect(staleGenerator.dispose).toHaveBeenCalledTimes(1);
  });
});
