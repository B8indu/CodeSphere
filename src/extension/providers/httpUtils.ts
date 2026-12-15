export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?:
      | 'AUTH_ERROR'
      | 'RATE_LIMIT'
      | 'MODEL_NOT_FOUND'
      | 'NETWORK_ERROR'
      | 'TIMEOUT'
      | 'ABORTED'
      | 'INVALID_RESPONSE'
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new ProviderError('Request was cancelled.', undefined, 'ABORTED');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('Request timed out'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(new Error('Request cancelled by user'));
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return response;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new ProviderError('Request was cancelled.', undefined, 'ABORTED');
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ProviderError(
        `Request timed out after ${timeoutMs} ms.`,
        undefined,
        'TIMEOUT'
      );
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new ProviderError(
      `Network error connecting to ${safeOrigin(url)}: ${detail}`,
      undefined,
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function assertOkResponse(
  res: Response,
  providerLabel: string
): Promise<void> {
  if (res.ok) return;

  let bodyText = '';
  try {
    bodyText = await res.text();
  } catch {
    bodyText = '';
  }

  let parsedMsg = bodyText.slice(0, 300);
  try {
    const json = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof json.error === 'string') parsedMsg = json.error;
    else if (json.error?.message) parsedMsg = json.error.message;
    else if (json.message) parsedMsg = json.message;
  } catch {
    // Keep raw text snippet
  }

  if (res.status === 401 || res.status === 403) {
    throw new ProviderError(
      `${providerLabel} authentication failed (${res.status}). Check your API key. ${parsedMsg}`.trim(),
      res.status,
      'AUTH_ERROR'
    );
  }
  if (res.status === 429) {
    throw new ProviderError(
      `${providerLabel} rate limit reached (429). Please wait and retry. ${parsedMsg}`.trim(),
      res.status,
      'RATE_LIMIT'
    );
  }
  if (res.status === 404) {
    throw new ProviderError(
      `${providerLabel} model or endpoint not found (404). ${parsedMsg}`.trim(),
      res.status,
      'MODEL_NOT_FOUND'
    );
  }
  throw new ProviderError(
    `${providerLabel} request failed (${res.status}): ${parsedMsg || res.statusText}`,
    res.status,
    'INVALID_RESPONSE'
  );
}

/**
 * Reads an NDJSON (newline-delimited JSON) stream, invoking onJson per parsed line.
 */
export async function readNdjsonStream<T>(
  body: ReadableStream<Uint8Array>,
  onJson: (item: T) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line.length > 0) {
          onJson(JSON.parse(line) as T);
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const trailing = buffer.trim();
    if (trailing.length > 0) {
      onJson(JSON.parse(trailing) as T);
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Reads a Server-Sent Events (SSE) stream and yields raw `data:` payloads.
 */
export async function readSseStream(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, '');
        buffer = buffer.slice(newlineIdx + 1);
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data.length > 0) {
            onData(data);
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const trailing = buffer.replace(/\r$/, '').trim();
    if (trailing.startsWith('data:')) {
      const data = trailing.slice(5).trim();
      if (data.length > 0) {
        onData(data);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```$/m.exec(trimmed);
  if (match) {
    return match[1].replace(/\r?\n$/, '');
  }
  return raw;
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}
