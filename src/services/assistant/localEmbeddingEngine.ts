import type { AssistantEngineStatus } from '../../types/assistant';
import { DEFAULT_LOCAL_MODEL_ID } from './assistantSettingsStorage';

export const LOCAL_MODEL_REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
export const LOCAL_MODEL_DTYPE = 'q8';
export const LOCAL_MODEL_APPROX_DOWNLOAD_MB = 135;

const RUNTIME_CACHE_NAME = 'chronicle-assistant-runtime-v1';
const RUNTIME_MJS_KEY = '/__chronicle_assistant_runtime__/ort-wasm-simd-threaded.jsep.mjs';
const RUNTIME_WASM_KEY = '/__chronicle_assistant_runtime__/ort-wasm-simd-threaded.jsep.wasm';

interface EmbeddingOutput {
  data: ArrayLike<number>;
  dims: number[];
  dispose?: () => void;
}

type EmbeddingPipeline = {
  (texts: string | string[], options?: { pooling: 'mean'; normalize: boolean }): Promise<EmbeddingOutput>;
  dispose?: () => Promise<void>;
};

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

type PipelineFactory = (
  task: 'feature-extraction',
  modelId: string,
  options: PipelineOptions
) => Promise<EmbeddingPipeline>;

export interface EmbedRequestOptions {
  modelId?: string;
  allowDownload?: boolean;
  signal?: AbortSignal;
  onStatus?: (status: AssistantEngineStatus) => void;
}

let extractor: EmbeddingPipeline | null = null;
let loadPromise: Promise<AssistantEngineStatus> | null = null;
let loadGeneration = 0;
let currentDevice: 'webgpu' | 'wasm' | undefined;
let currentStatus: AssistantEngineStatus = { state: 'idle', progress: 0 };
let runtimeBlobUrls: string[] = [];

function abortError(): Error {
  const error = new Error('The local embedding operation was aborted');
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
  if (!response.ok) throw new Error(`Failed to cache assistant runtime file: ${response.status}`);
  await cache.put(key, response.clone());
  return response;
}

async function configureRuntime(
  env: typeof import('@huggingface/transformers').env,
  options: EmbedRequestOptions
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
  wasm.numThreads = canUseThreads ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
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
    // Packaged runtime URLs remain available when Cache Storage is restricted.
    wasm.wasmPaths = urls;
    wasm.wasmBinary = undefined;
  }
}

async function performLoad(
  modelId: string,
  options: EmbedRequestOptions,
  generation: number
): Promise<AssistantEngineStatus> {
  const { env, pipeline } = await import('@huggingface/transformers');
  const previousEnv = {
    allowLocalModels: env.allowLocalModels,
    allowRemoteModels: env.allowRemoteModels,
    localModelPath: env.localModelPath,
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
      message: device === 'webgpu' ? 'Loading local model on WebGPU…' : 'Loading local model on WASM…',
    });

    try {
      await configureRuntime(env, options);
      const created = await createPipeline('feature-extraction', modelId, {
        revision: LOCAL_MODEL_REVISION,
        dtype: LOCAL_MODEL_DTYPE,
        device,
        local_files_only: options.allowDownload !== true,
        progress_callback: progress => {
          throwIfAborted(options.signal);
          if (progress.status === 'progress' && typeof progress.progress === 'number') {
            updateLoadStatus({
              state: 'loading',
              device,
              progress: Math.max(0, Math.min(100, progress.progress)),
              message: progress.file || 'Downloading model files…',
            });
          }
        },
      });
      if (generation !== loadGeneration) {
        await created?.dispose?.();
        throw abortError();
      }
      extractor = created;
      currentDevice = device;
      return updateLoadStatus({ state: 'ready', device, progress: 100 });
    } catch (error) {
      if (generation === loadGeneration) extractor = null;
      lastError = error;
      if (error instanceof Error && error.name === 'AbortError') throw error;
    } finally {
      env.allowLocalModels = previousEnv.allowLocalModels;
      env.allowRemoteModels = previousEnv.allowRemoteModels;
      env.localModelPath = previousEnv.localModelPath;
    }
  }

  const message = lastError instanceof Error ? lastError.message : 'Failed to load the local embedding model';
  if (generation === loadGeneration) {
    updateStatus({ state: 'error', progress: 0, message }, options.onStatus);
  }
  throw lastError instanceof Error ? lastError : new Error(message);
}

export async function ensureLocalEmbeddingModel(
  modelId = DEFAULT_LOCAL_MODEL_ID,
  options: EmbedRequestOptions = {}
): Promise<AssistantEngineStatus> {
  throwIfAborted(options.signal);
  if (extractor) {
    return updateStatus({ state: 'ready', device: currentDevice, progress: 100 }, options.onStatus);
  }
  if (loadPromise) return loadPromise;

  const generation = ++loadGeneration;
  const promise = performLoad(modelId, options, generation);
  loadPromise = promise;
  try {
    return await promise;
  } finally {
    if (loadPromise === promise) loadPromise = null;
  }
}

export async function embedTexts(
  texts: string[],
  kind: 'query' | 'passage',
  options: EmbedRequestOptions = {}
): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  await ensureLocalEmbeddingModel(options.modelId || DEFAULT_LOCAL_MODEL_ID, options);
  const activeExtractor = extractor;
  if (!activeExtractor) throw new Error('The local embedding model is not loaded');

  const vectors: Float32Array[] = [];
  const batchSize = 8;
  for (let start = 0; start < texts.length; start += batchSize) {
    throwIfAborted(options.signal);
    const batch = texts.slice(start, start + batchSize).map(text => `${kind}: ${text}`);
    const output = await activeExtractor(batch, { pooling: 'mean', normalize: true });
    const dimensions = output.dims[output.dims.length - 1];
    if (!dimensions || output.data.length !== batch.length * dimensions) {
      throw new Error(`Unexpected embedding shape: ${output.dims.join('x')}`);
    }

    for (let batchIndex = 0; batchIndex < batch.length; batchIndex += 1) {
      const offset = batchIndex * dimensions;
      const vector = new Float32Array(dimensions);
      for (let index = 0; index < dimensions; index += 1) {
        vector[index] = Number(output.data[offset + index]);
      }
      vectors.push(vector);
    }
    output.dispose?.();
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  return vectors;
}

export function getLocalEmbeddingEngineStatus(): AssistantEngineStatus {
  return { ...currentStatus };
}

export function isLocalEmbeddingModelLoaded(): boolean {
  return extractor !== null;
}

export async function unloadLocalEmbeddingModel(): Promise<void> {
  loadGeneration += 1;
  loadPromise = null;
  const activeExtractor = extractor;
  extractor = null;
  currentDevice = undefined;
  currentStatus = { state: 'idle', progress: 0 };
  await activeExtractor?.dispose?.();
  clearRuntimeBlobUrls();
}

export async function deleteLocalEmbeddingModelCache(modelId = DEFAULT_LOCAL_MODEL_ID): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  await unloadLocalEmbeddingModel();
  await caches.delete(RUNTIME_CACHE_NAME);
  const cache = await caches.open('transformers-cache');
  const requests = await cache.keys();
  let deleted = 0;

  for (const request of requests) {
    if (request.url.includes(modelId)) {
      if (await cache.delete(request)) deleted += 1;
    }
  }
  return deleted;
}
