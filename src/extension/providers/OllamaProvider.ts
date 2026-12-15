import type {
  ProviderHealthResult,
  ProviderProfile,
} from '../../shared/types/index.js';
import {
  assertOkResponse,
  fetchWithTimeout,
  ProviderError,
  readNdjsonStream,
  stripMarkdownCodeFences,
} from './httpUtils.js';
import type {
  AIProvider,
  ChatRequestOptions,
  CompletionRequestOptions,
} from './types.js';

interface OllamaChatChunk {
  message?: { role?: string; content?: string };
  done?: boolean;
  error?: string;
}

interface OllamaGenerateResponse {
  response?: string;
  error?: string;
}

interface OllamaTagsResponse {
  models?: Array<{ name: string }>;
}

export class OllamaProvider implements AIProvider {
  readonly kind = 'ollama' as const;

  constructor(
    private readonly profile: ProviderProfile,
    private readonly apiKey?: string
  ) {}

  private endpoint(subpath: string): string {
    return `${this.profile.baseUrl.replace(/\/+$/, '')}${subpath}`;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      h['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return h;
  }

  async chat(options: ChatRequestOptions): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/api/chat'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: options.model || this.profile.defaultModel,
          messages: options.messages,
          stream: false,
          options: {
            temperature: options.temperature ?? 0.2,
            ...(options.maxTokens ? { num_predict: options.maxTokens } : {}),
          },
        }),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as OllamaChatChunk;
    if (json.error) {
      throw new ProviderError(json.error, undefined, 'INVALID_RESPONSE');
    }
    return json.message?.content ?? '';
  }

  async streamChat(
    options: ChatRequestOptions,
    onDelta: (chunk: string) => void
  ): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/api/chat'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: options.model || this.profile.defaultModel,
          messages: options.messages,
          stream: true,
          options: {
            temperature: options.temperature ?? 0.2,
            ...(options.maxTokens ? { num_predict: options.maxTokens } : {}),
          },
        }),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    if (!res.body) {
      throw new ProviderError(
        'Ollama returned an empty response body.',
        undefined,
        'INVALID_RESPONSE'
      );
    }

    let accumulated = '';
    await readNdjsonStream<OllamaChatChunk>(res.body, (item) => {
      if (item.error) {
        throw new ProviderError(item.error, undefined, 'INVALID_RESPONSE');
      }
      const delta = item.message?.content ?? '';
      if (delta.length > 0) {
        accumulated += delta;
        onDelta(delta);
      }
    });

    return accumulated;
  }

  async completeCode(options: CompletionRequestOptions): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/api/generate'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: options.model || this.profile.defaultModel,
          prompt: options.prefix,
          suffix: options.suffix,
          stream: false,
          options: {
            temperature: 0.1,
            num_predict: options.maxTokens ?? 128,
            stop: ['\n\n\n', '```'],
          },
        }),
      },
      Math.min(this.profile.timeoutMs, 15000),
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as OllamaGenerateResponse;
    return stripMarkdownCodeFences(json.response ?? '');
  }

  async listModels(): Promise<string[]> {
    const res = await fetchWithTimeout(
      this.endpoint('/api/tags'),
      { method: 'GET', headers: this.headers() },
      10000
    );
    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as OllamaTagsResponse;
    return (json.models ?? []).map((m) => m.name);
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const start = Date.now();
    try {
      const models = await this.listModels();
      return {
        providerId: this.profile.id,
        ok: true,
        latencyMs: Date.now() - start,
        message:
          models.length > 0
            ? `Connected to Ollama (${models.length} local models available).`
            : 'Connected to Ollama, but no models are pulled yet (run: ollama pull qwen2.5-coder:7b).',
        models,
      };
    } catch (err) {
      return {
        providerId: this.profile.id,
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
