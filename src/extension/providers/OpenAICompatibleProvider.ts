import type {
  ProviderHealthResult,
  ProviderKind,
  ProviderProfile,
} from '../../shared/types/index.js';
import {
  assertOkResponse,
  fetchWithTimeout,
  ProviderError,
  readSseStream,
  stripMarkdownCodeFences,
} from './httpUtils.js';
import type {
  AIProvider,
  ChatRequestOptions,
  CompletionRequestOptions,
} from './types.js';

interface OpenAIChatResponse {
  choices?: Array<{
    message?: { content?: string };
    delta?: { content?: string };
  }>;
}

interface OpenAIModelsResponse {
  data?: Array<{ id: string }>;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly kind: ProviderKind;

  constructor(
    private readonly profile: ProviderProfile,
    private readonly apiKey?: string
  ) {
    this.kind = profile.kind;
  }

  private endpoint(subpath: string): string {
    return `${this.profile.baseUrl.replace(/\/+$/, '')}${subpath}`;
  }

  private headers(): Record<string, string> {
    if (this.profile.requiresApiKey && !this.apiKey) {
      throw new ProviderError(
        `Missing API key for ${this.profile.name}. Add your key in Model Providers.`,
        401,
        'AUTH_ERROR'
      );
    }
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      h['Authorization'] = `Bearer ${this.apiKey}`;
    }
    return h;
  }

  async chat(options: ChatRequestOptions): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/chat/completions'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: options.model || this.profile.defaultModel,
          messages: options.messages,
          temperature: options.temperature ?? 0.2,
          ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          stream: false,
        }),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as OpenAIChatResponse;
    return json.choices?.[0]?.message?.content ?? '';
  }

  async streamChat(
    options: ChatRequestOptions,
    onDelta: (chunk: string) => void
  ): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/chat/completions'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: options.model || this.profile.defaultModel,
          messages: options.messages,
          temperature: options.temperature ?? 0.2,
          ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          stream: true,
        }),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    if (!res.body) {
      throw new ProviderError(
        `${this.profile.name} returned an empty stream.`,
        undefined,
        'INVALID_RESPONSE'
      );
    }

    let accumulated = '';
    await readSseStream(res.body, (data) => {
      if (data === '[DONE]') return;
      try {
        const parsed = JSON.parse(data) as OpenAIChatResponse;
        const delta = parsed.choices?.[0]?.delta?.content ?? '';
        if (delta.length > 0) {
          accumulated += delta;
          onDelta(delta);
        }
      } catch {
        // Ignore non-JSON keepalive events
      }
    });

    return accumulated;
  }

  async completeCode(options: CompletionRequestOptions): Promise<string> {
    const prompt = [
      `Complete the ${options.language} code in "${options.filePath}" at the <CURSOR> marker.`,
      'Return ONLY the code to insert at <CURSOR> without explanations or markdown fences.',
      '',
      '<PREFIX>',
      options.prefix.slice(-2500),
      '</PREFIX>',
      '<CURSOR>',
      '<SUFFIX>',
      options.suffix.slice(0, 800),
      '</SUFFIX>',
    ].join('\n');

    const text = await this.chat({
      model: options.model || this.profile.defaultModel,
      messages: [
        {
          role: 'system',
          content:
            'You are a precise code completion engine. Output only raw code continuation without backticks.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      maxTokens: options.maxTokens ?? 128,
      signal: options.signal,
    });

    return stripMarkdownCodeFences(text);
  }

  async listModels(): Promise<string[]> {
    const res = await fetchWithTimeout(
      this.endpoint('/models'),
      { method: 'GET', headers: this.headers() },
      12000
    );
    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as OpenAIModelsResponse;
    return (json.data ?? []).map((m) => m.id).sort();
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const start = Date.now();
    try {
      const models = await this.listModels();
      return {
        providerId: this.profile.id,
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to ${this.profile.name} (${models.length} models listed).`,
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
