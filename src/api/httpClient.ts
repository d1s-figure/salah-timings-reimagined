export type ApiErrorCategory =
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'http'
  | 'content_type'
  | 'invalid_json'
  | 'schema'
  | 'provider';

export class ApiError extends Error {
  readonly category: ApiErrorCategory;
  readonly status?: number;
  readonly userMessage: string;

  constructor(params: {
    category: ApiErrorCategory;
    message: string;
    userMessage: string;
    status?: number;
    cause?: unknown;
  }) {
    super(params.message, { cause: params.cause });
    this.name = 'ApiError';
    this.category = params.category;
    this.status = params.status;
    this.userMessage = params.userMessage;
  }
}

export interface HttpGetOptions {
  url: URL;
  timeoutMs?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  dedupe?: boolean;
}

interface InFlightEntry {
  promise: Promise<unknown>;
  controller: AbortController;
  subscribers: number;
}

const inFlightRequests = new Map<string, InFlightEntry>();

export function clearInFlightRequestsForTests(): void {
  inFlightRequests.clear();
}

function isTransientStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  if (error.category === 'network' || error.category === 'timeout') {
    return true;
  }
  if (error.category === 'http' && typeof error.status === 'number') {
    return isTransientStatus(error.status);
  }
  return false;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new ApiError({
        category: 'aborted',
        message: 'Request cancelled before retry delay.',
        userMessage: 'Request was cancelled.',
      }),
    );
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new ApiError({
          category: 'aborted',
          message: 'Request cancelled during retry delay.',
          userMessage: 'Request was cancelled.',
        }),
      );
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchJsonOnce(
  url: URL,
  timeoutMs: number,
  parentSignal: AbortSignal,
  headers?: Record<string, string>,
): Promise<unknown> {
  if (parentSignal.aborted) {
    throw new ApiError({
      category: 'aborted',
      message: 'Request was aborted.',
      userMessage: 'Request was cancelled.',
    });
  }

  const attemptController = new AbortController();
  const timeoutState = { timedOut: false };

  const onParentAbort = () => {
    attemptController.abort();
  };
  parentSignal.addEventListener('abort', onParentAbort, { once: true });

  const timeoutHandle = setTimeout(() => {
    timeoutState.timedOut = true;
    attemptController.abort();
  }, timeoutMs);

  let response: Response;
  let rawText: string;
  let contentType = '';
  let isJsonContentType = false;

  try {
    try {
      response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...headers,
        },
        signal: attemptController.signal,
      });
    } catch (err) {
      if (timeoutState.timedOut) {
        throw new ApiError({
          category: 'timeout',
          message: `Request timed out after ${timeoutMs}ms: ${url.origin}${url.pathname}`,
          userMessage: 'The request took too long to respond. Please try again.',
          cause: err,
        });
      }
      if (
        attemptController.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        throw new ApiError({
          category: 'aborted',
          message: 'Request aborted by caller.',
          userMessage: 'Request was cancelled.',
          cause: err,
        });
      }
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      throw new ApiError({
        category: 'network',
        message: `Network request failed for ${url.origin}${url.pathname}`,
        userMessage: offline
          ? 'You appear to be offline. Connect to the internet and try again.'
          : 'Could not reach the service (it may be temporarily unavailable). Please try again shortly.',
        cause: err,
      });
    }

    contentType = response.headers.get('content-type') ?? '';
    isJsonContentType = /\bapplication\/(?:json|problem\+json)\b/i.test(contentType);

    try {
      rawText = await response.text();
    } catch (err) {
      if (timeoutState.timedOut) {
        throw new ApiError({
          category: 'timeout',
          message: `Response stream timed out after ${timeoutMs}ms: ${url.origin}${url.pathname}`,
          userMessage: 'The request took too long to respond. Please try again.',
          status: response.status,
          cause: err,
        });
      }
      if (
        attemptController.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        throw new ApiError({
          category: 'aborted',
          message: 'Response read aborted by caller.',
          userMessage: 'Request was cancelled.',
          status: response.status,
          cause: err,
        });
      }
      throw new ApiError({
        category: 'network',
        message: `Failed to read response body (${response.status}).`,
        userMessage: 'Connection was interrupted while loading data.',
        status: response.status,
        cause: err,
      });
    }
  } finally {
    clearTimeout(timeoutHandle);
    parentSignal.removeEventListener('abort', onParentAbort);
  }

  if (!response.ok) {
    // Attempt to read structured JSON error only if JSON content-type
    let providerMessage: string | undefined;
    if (isJsonContentType) {
      try {
        const errPayload = JSON.parse(rawText) as { data?: unknown; status?: unknown };
        if (typeof errPayload.data === 'string' && errPayload.data.trim().length > 0) {
          providerMessage = errPayload.data.trim();
        }
      } catch {
        // Ignore parse failure on error body
      }
    }
    throw new ApiError({
      category: 'http',
      status: response.status,
      message: `HTTP ${response.status} from ${url.origin}${url.pathname}${providerMessage ? `: ${providerMessage}` : ''}`,
      userMessage:
        response.status === 429
          ? 'The service is temporarily rate-limiting requests. Please wait a moment and try again.'
          : 'Unable to complete the request right now.',
    });
  }

  if (!isJsonContentType) {
    throw new ApiError({
      category: 'content_type',
      status: response.status,
      message: `Expected JSON content-type, got "${contentType || 'missing'}"`,
      userMessage: 'The service returned an unexpected format.',
    });
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch (err) {
    throw new ApiError({
      category: 'invalid_json',
      status: response.status,
      message: 'Response body contained malformed JSON.',
      userMessage: 'The service returned unreadable data.',
      cause: err,
    });
  }
}

async function fetchJsonWithRetry(
  url: URL,
  timeoutMs: number,
  maxRetries: number,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<unknown> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= maxRetries) {
    try {
      return await fetchJsonOnce(url, timeoutMs, signal, headers);
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isRetryableError(err) || signal.aborted) {
        throw err;
      }
      const backoffMs = Math.min(2000, 350 * 2 ** attempt);
      attempt += 1;
      await sleepWithSignal(backoffMs, signal);
    }
  }

  throw lastError;
}

/**
 * Centralized JSON GET client with timeout, retry, AbortSignal support, and safe request deduplication.
 * If one caller aborts while another active caller shares the same in-flight GET, the network call continues
 * for the remaining subscriber and only aborts when the last subscriber cancels.
 */
export async function httpGetJson(options: HttpGetOptions): Promise<unknown> {
  const {
    url,
    timeoutMs = 12_000,
    maxRetries = 2,
    signal,
    headers,
    dedupe = true,
  } = options;

  if (signal?.aborted) {
    throw new ApiError({
      category: 'aborted',
      message: 'Request was already aborted.',
      userMessage: 'Request was cancelled.',
    });
  }

  const key = url.toString();

  if (!dedupe) {
    const controller = new AbortController();
    const onAbort = () => {
      controller.abort();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      return await fetchJsonWithRetry(url, timeoutMs, maxRetries, controller.signal, headers);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  let entry = inFlightRequests.get(key);
  if (!entry) {
    const sharedController = new AbortController();
    const rawPromise = fetchJsonWithRetry(
      url,
      timeoutMs,
      maxRetries,
      sharedController.signal,
      headers,
    );

    const createdEntry: InFlightEntry = {
      promise: rawPromise,
      controller: sharedController,
      subscribers: 0,
    };
    createdEntry.promise = rawPromise.finally(() => {
      if (inFlightRequests.get(key) === createdEntry) {
        inFlightRequests.delete(key);
      }
    });
    entry = createdEntry;
    inFlightRequests.set(key, createdEntry);
  }

  entry.subscribers += 1;

  return new Promise<unknown>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener('abort', onCallerAbort);
    };

    const onCallerAbort = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      entry.subscribers = Math.max(0, entry.subscribers - 1);
      if (entry.subscribers === 0) {
        entry.controller.abort();
        inFlightRequests.delete(key);
      }
      reject(
        new ApiError({
          category: 'aborted',
          message: 'Request cancelled by caller.',
          userMessage: 'Request was cancelled.',
        }),
      );
    };

    signal?.addEventListener('abort', onCallerAbort, { once: true });

    entry.promise.then(
      (data) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        entry.subscribers = Math.max(0, entry.subscribers - 1);
        resolve(data);
      },
      (err: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        entry.subscribers = Math.max(0, entry.subscribers - 1);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}
