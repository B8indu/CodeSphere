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
  AIMessage,
  AIProvider,
  ChatRequestOptions,
  CompletionRequestOptions,
} from './types.js';

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

interface GeminiModelsResponse {
  models?: Array<{ name: string }>;
}

export class GeminiProvider implements AIProvider {
  readonly kind = 'gemini' as const;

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
        'Missing Google Gemini API key. Configure it in Model Providers.',
        401,
        'AUTH_ERROR'
      );
    }
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': this.apiKey,
    };
  }

  private buildBody(options: ChatRequestOptions) {
    const systemParts = options.messages
      .filter((m) => m.role === 'system')
      .map((m) => ({ text: m.content }));
    const contents = options.messages
      .filter((m: AIMessage) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    return {
      ...(systemParts.length > 0
        ? { systemInstruction: { parts: systemParts } }
        : {}),
      contents,
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        ...(options.maxTokens ? { maxOutputTokens: options.maxTokens } : {}),
      },
    };
  }

  async chat(options: ChatRequestOptions): Promise<string> {
    const model = options.model || this.profile.defaultModel;
    const res = await fetchWithTimeout(
      this.endpoint(`/models/${encodeURIComponent(model)}:generateContent`),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(this.buildBody(options)),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    const json = (await res.json()) as GeminiResponse;
    return (
      json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ??
      ''
    );
  }

  async streamChat(
    options: ChatRequestOptions,
    onDelta: (chunk: string) => void
  ): Promise<string> {
    const model = options.model || this.profile.defaultModel;
    const res = await fetchWithTimeout(
      this.endpoint(
        `/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
      ),
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(this.buildBody(options)),
      },
      this.profile.timeoutMs,
      options.signal
    );

    await assertOkResponse(res, this.profile.name);
    if (!res.body) {
      throw new ProviderError(
        'Gemini returned an empty stream.',
        undefined,
        'INVALID_RESPONSE'
      );
    }

    let accumulated = '';
    await readSseStream(res.body, (data) => {
      try {
        const json = JSON.parse(data) as GeminiResponse;
        const delta =
          json.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? '')
            .join('') ?? '';
        if (delta.length > 0) {
          accumulated += delta;
          onDelta(delta);
        }
      } catch {
        // Ignore non-JSON events
      }
    });

    return accumulated;
  }

  async completeCode(options: CompletionRequestOptions): Promise<string> {
    const prompt = [
      `Complete the ${options.language} code in "${options.filePath}" at <CURSOR>. Return only raw continuation code without markdown fences.`,
      `<PREFIX>\n${options.prefix.slice(-2500)}\n</PREFIX>`,
      `<CURSOR>`,
      `<SUFFIX>\n${options.suffix.slice(0, 800)}\n</SUFFIX>`,
    ].join('\n');

    const text = await this.chat({
      model: options.model || this.profile.defaultModel,
      messages: [
        {
          role: 'system',
          content: 'Output only code continuation without backticks.',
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
    const json = (await res.json()) as GeminiModelsResponse;
    return (json.models ?? [])
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((name) => name.includes('gemini'));
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const start = Date.now();
    try {
      const models = await this.listModels();
      return {
        providerId: this.profile.id,
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to Google Gemini (${models.length} Gemini models available).`,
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
