import type {
  ProviderHealthResult,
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

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>;
}

interface AnthropicStreamEvent {
  type?: string;
  delta?: { type?: string; text?: string };
}

interface AnthropicModelsResponse {
  data?: Array<{ id: string }>;
}

export class AnthropicProvider implements AIProvider {
  readonly kind = 'anthropic' as const;

  constructor(
    private readonly profile: ProviderProfile,
    private readonly apiKey?: string
  ) {}

  private endpoint(subpath: string): string {
    return `${this.profile.baseUrl.replace(/\/+$/, '')}${subpath}`;
  }

  private headers(): Record<string, string> {
    if (!this.apiKey) {
      throw new ProviderError(
        'Missing Anthropic API key. Configure it in Model Providers.',
        401,
        'AUTH_ERROR'
      );
    }
    return {
      'Content-Type': 'application/json',
      'x-api-key': this.apiKey,
      'anthropic-version': '2023-06-01',
    };
  }

  private buildBody(options: ChatRequestOptions, stream: boolean) {
    const systemText = options.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');

    const messages = options.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    return {
      model: options.model || this.profile.defaultModel,
      max_tokens: options.maxTokens ?? 4096,
      temperature: options.temperature ?? 0.2,
      ...(systemText ? { system: systemText } : {}),
      messages,
      stream,
    };
  }

  async chat(options: ChatRequestOptions): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/messages'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(this.buildBody(options, false)),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as AnthropicResponse;
    return (json.content ?? [])
      .filter((c) => c.type === 'text')
      .map((c) => c.text ?? '')
      .join('');
  }

  async streamChat(
    options: ChatRequestOptions,
    onDelta: (chunk: string) => void
  ): Promise<string> {
    const res = await fetchWithTimeout(
      this.endpoint('/messages'),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(this.buildBody(options, true)),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    if (!res.body) {
      throw new ProviderError(
        'Anthropic returned an empty stream.',
        undefined,
        'INVALID_RESPONSE'
      );
    }

    let accumulated = '';
    await readSseStream(res.body, (data) => {
      try {
        const evt = JSON.parse(data) as AnthropicStreamEvent;
        if (evt.type === 'content_block_delta' && evt.delta?.text) {
          accumulated += evt.delta.text;
          onDelta(evt.delta.text);
        }
      } catch {
        // Ignore non-JSON events
      }
    });

    return accumulated;
  }

  async completeCode(options: CompletionRequestOptions): Promise<string> {
    const prompt = [
      `Complete the ${options.language} code in "${options.filePath}" at <CURSOR>. Return ONLY the code to insert.`,
      `<PREFIX>\n${options.prefix.slice(-2500)}\n</PREFIX>`,
      `<CURSOR>`,
      `<SUFFIX>\n${options.suffix.slice(0, 800)}\n</SUFFIX>`,
    ].join('\n');

    const text = await this.chat({
      model: options.model || this.profile.defaultModel,
      messages: [
        {
          role: 'system',
          content: 'Output only raw code continuation without backticks.',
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
    const json = (await res.json()) as AnthropicModelsResponse;
    return (json.data ?? []).map((m) => m.id);
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const start = Date.now();
    try {
      const models = await this.listModels();
      return {
        providerId: this.profile.id,
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to Anthropic (${models.length} models listed).`,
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
