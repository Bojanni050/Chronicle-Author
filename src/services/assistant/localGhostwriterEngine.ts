import type { AssistantEngineStatus, GhostwriterMessage } from '../../types/assistant';
import {
  GHOSTWRITER_MAX_NEW_TOKENS,
  GHOSTWRITER_MODEL_DTYPE,
  GHOSTWRITER_MODEL_ID,
  GHOSTWRITER_MODEL_REVISION,
} from './ghostwriterConfig';
import { extractGhostwriterText } from './ghostwriterService';

const RUNTIME_CACHE_NAME = 'chronicle-ghostwriter-runtime-v1';
const RUNTIME_MJS_KEY = '/__chronicle_ghostwriter_runtime__/ort-wasm-simd-threaded.jsep.mjs';
const RUNTIME_WASM_KEY = '/__chronicle_ghostwriter_runtime__/ort-wasm-simd-threaded.jsep.wasm';

interface ModelProgress {
  status: string;
  file?: string;
  progress?: number;
}

interface PipelineOptions {
  revision: string;
  dtype: string;
  device: 'webgpu' | 'wasm';
  local_files_only: boolean;
  progress_callback: (progress: ModelProgress) => void;
}

type GeneratorPipeline = {
  (messages: GhostwriterMessage[], options?: Record<string, unknown>): Promise<unknown>;
  dispose?: () => Promise<void>;
};

type PipelineFactory = (
  task: 'text-generation',
  modelId: string,
  options: PipelineOptions
) => Promise<GeneratorPipeline>;

export interface GhostwriterEngineOptions {
  modelId?: string;
  allowDownload?: boolean;
  signal?: AbortSignal;
  onStatus?: (status: AssistantEngineStatus) => void;
}

export interface GhostwriterGenerateOptions extends Omit<GhostwriterEngineOptions, 'allowDownload'> {
  maxNewTokens?: number;
}

let generator: GeneratorPipeline | null = null;
let loadPromise: Promise<AssistantEngineStatus> | null = null;
let loadingModelId: string | null = null;
let loadGeneration = 0;
let currentDevice: 'webgpu' | 'wasm' | undefined;
let currentModelId: string | null = null;
let currentStatus: AssistantEngineStatus = { state: 'idle', progress: 0 };
let runtimeBlobUrls: string[] = [];

function abortError(): Error {
  const error = new Error('The local ghostwriter operation was aborted');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function updateStatus(
  status: AssistantEngineStatus,
  onStatus?: (status: AssistantEngineStatus) => void
): AssistantEngineStatus {
  currentStatus = { ...status };
  onStatus?.(currentStatus);
  return currentStatus;
}

async function hasWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpuNavigator = navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<unknown> };
  };
  if (!gpuNavigator.gpu) return false;
  try {
    return Boolean(await gpuNavigator.gpu.requestAdapter());
  } catch {
    return false;
  }
}

function clearRuntimeBlobUrls(): void {
  runtimeBlobUrls.forEach(url => URL.revokeObjectURL(url));
  runtimeBlobUrls = [];
}

async function getRuntimeUrls(): Promise<{ mjs: string; wasm: string }> {
  const [mjs, wasm] = await Promise.all([
    import('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs?url'),
    import('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'),
  ]);
  return { mjs: mjs.default, wasm: wasm.default };
}

async function getRuntimeResponse(
  cache: Cache,
  key: string,
  url: string,
  allowDownload: boolean
): Promise<Response | null> {
  const cached = await cache.match(key);
  if (cached) return cached;
  if (!allowDownload) return null;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to cache ghostwriter runtime file: ${response.status}`);
  await cache.put(key, response.clone());
  return response;
}

async function configureRuntime(
  env: typeof import('@huggingface/transformers').env,
  options: GhostwriterEngineOptions
): Promise<void> {
  const allowDownload = options.allowDownload === true;
  env.allowLocalModels = !allowDownload;
  env.allowRemoteModels = allowDownload;
  env.localModelPath = 'https://chronicle.invalid/';
  env.useBrowserCache = true;
  clearRuntimeBlobUrls();
  const wasm = env.backends.onnx.wasm;
  if (!wasm) return;

  const canUseThreads = typeof SharedArrayBuffer !== 'undefined'
    && typeof crossOriginIsolated !== 'undefined'
    && crossOriginIsolated;
  const concurrency = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
  wasm.numThreads = canUseThreads ? Math.min(4, concurrency) : 1;
  wasm.simd = true;
  wasm.wasmBinary = undefined;

  const urls = await getRuntimeUrls();
  wasm.wasmPaths = urls;
  if (typeof caches === 'undefined') return;

  try {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    const [mjsResponse, wasmResponse] = await Promise.all([
      getRuntimeResponse(cache, RUNTIME_MJS_KEY, urls.mjs, allowDownload),
      getRuntimeResponse(cache, RUNTIME_WASM_KEY, urls.wasm, allowDownload),
    ]);
    if (!allowDownload && mjsResponse && wasmResponse) {
      const mjsBlobUrl = URL.createObjectURL(await mjsResponse.blob());
      runtimeBlobUrls.push(mjsBlobUrl);
      wasm.wasmPaths = { mjs: mjsBlobUrl, wasm: urls.wasm };
      wasm.wasmBinary = await wasmResponse.arrayBuffer();
    }
  } catch {
    wasm.wasmPaths = urls;
    wasm.wasmBinary = undefined;
  }
}

async function performLoad(
  modelId: string,
  options: GhostwriterEngineOptions,
  generation: number
): Promise<AssistantEngineStatus> {
  const { env, pipeline } = await import('@huggingface/transformers');
  const previousEnv = {
    allowLocalModels: env.allowLocalModels,
    allowRemoteModels: env.allowRemoteModels,
    localModelPath: env.localModelPath,
    useBrowserCache: env.useBrowserCache,
  };
  const createPipeline = pipeline as unknown as PipelineFactory;
  const devices: Array<'webgpu' | 'wasm'> = await hasWebGpuAdapter() ? ['webgpu', 'wasm'] : ['wasm'];
  let lastError: unknown = null;
  const updateLoadStatus = (status: AssistantEngineStatus) => {
    if (generation !== loadGeneration) throw abortError();
    return updateStatus(status, options.onStatus);
  };

  for (const device of devices) {
    throwIfAborted(options.signal);
    updateLoadStatus({
      state: 'loading',
      device,
      progress: 0,
      message: device === 'webgpu' ? 'Loading ghostwriter on WebGPU…' : 'Loading ghostwriter on WASM…',
    });

    try {
      await configureRuntime(env, options);
      const created = await createPipeline('text-generation', modelId, {
        revision: GHOSTWRITER_MODEL_REVISION,
        dtype: GHOSTWRITER_MODEL_DTYPE,
        device,
        local_files_only: options.allowDownload !== true,
        progress_callback: progress => {
          throwIfAborted(options.signal);
          if (progress.status === 'progress' && typeof progress.progress === 'number') {
            updateLoadStatus({
              state: 'loading',
              device,
              progress: Math.max(0, Math.min(100, progress.progress)),
              message: progress.file || 'Downloading ghostwriter model files…',
            });
          }
        },
      });
      if (generation !== loadGeneration) {
        await created?.dispose?.();
        throw abortError();
      }
      generator = created;
      currentModelId = modelId;
      currentDevice = device;
      return updateLoadStatus({ state: 'ready', device, progress: 100 });
    } catch (error) {
      if (generation === loadGeneration) generator = null;
      lastError = error;
      if (error instanceof Error && error.name === 'AbortError') throw error;
    } finally {
      env.allowLocalModels = previousEnv.allowLocalModels;
      env.allowRemoteModels = previousEnv.allowRemoteModels;
      env.localModelPath = previousEnv.localModelPath;
      env.useBrowserCache = previousEnv.useBrowserCache;
    }
  }

  const message = lastError instanceof Error ? lastError.message : 'Failed to load the local ghostwriter model';
  if (generation === loadGeneration) {
    updateStatus({ state: 'error', progress: 0, message }, options.onStatus);
  }
  throw lastError instanceof Error ? lastError : new Error(message);
}

export async function ensureLocalGhostwriterModel(
  modelId = GHOSTWRITER_MODEL_ID,
  options: GhostwriterEngineOptions = {}
): Promise<AssistantEngineStatus> {
  throwIfAborted(options.signal);
  if (generator && currentModelId === modelId) {
    return updateStatus({ state: 'ready', device: currentDevice, progress: 100 }, options.onStatus);
  }
  if (generator) await unloadLocalGhostwriterModel();
  if (loadPromise) {
    if (loadingModelId !== modelId) throw new Error('Another ghostwriter model is already loading');
    return loadPromise;
  }

  const generation = ++loadGeneration;
  loadingModelId = modelId;
  const promise = performLoad(modelId, options, generation);
  loadPromise = promise;
  try {
    return await promise;
  } finally {
    if (loadPromise === promise) {
      loadPromise = null;
      loadingModelId = null;
    }
  }
}

/** Generation always uses local files; downloading requires the separate ensure API/opt-in. */
export async function generateGhostwriterText(
  messages: GhostwriterMessage[],
  options: GhostwriterGenerateOptions = {}
): Promise<string> {
  throwIfAborted(options.signal);
  const modelId = options.modelId || GHOSTWRITER_MODEL_ID;
  await ensureLocalGhostwriterModel(modelId, {
    ...options,
    allowDownload: false,
  });
  const activeGenerator = generator;
  if (!activeGenerator) throw new Error('The local ghostwriter model is not loaded');
  const generationAtStart = loadGeneration;
  throwIfAborted(options.signal);

  const maxNewTokens = Math.max(1, Math.min(256, Math.floor(options.maxNewTokens ?? GHOSTWRITER_MAX_NEW_TOKENS)));
  const output = await activeGenerator(messages, {
    max_new_tokens: maxNewTokens,
    do_sample: true,
    temperature: 0.7,
    top_p: 0.9,
    repetition_penalty: 1.1,
    no_repeat_ngram_size: 3,
  });
  throwIfAborted(options.signal);
  if (generationAtStart !== loadGeneration) throw abortError();
  const text = extractGhostwriterText(output);
  if (!text) throw new Error('The local ghostwriter returned an empty response');
  return text;
}

export function getLocalGhostwriterEngineStatus(): AssistantEngineStatus {
  return { ...currentStatus };
}

export function isLocalGhostwriterModelLoaded(): boolean {
  return generator !== null;
}

export async function unloadLocalGhostwriterModel(): Promise<void> {
  loadGeneration += 1;
  loadPromise = null;
  loadingModelId = null;
  const activeGenerator = generator;
  generator = null;
  currentModelId = null;
  currentDevice = undefined;
  currentStatus = { state: 'idle', progress: 0 };
  await activeGenerator?.dispose?.();
  clearRuntimeBlobUrls();
}

export async function deleteLocalGhostwriterModelCache(modelId = GHOSTWRITER_MODEL_ID): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  await unloadLocalGhostwriterModel();
  await caches.delete(RUNTIME_CACHE_NAME);
  const cache = await caches.open('transformers-cache');
  const requests = await cache.keys();
  let deleted = 0;
  for (const request of requests) {
    if (request.url.includes(modelId) && await cache.delete(request)) deleted += 1;
  }
  return deleted;
}
