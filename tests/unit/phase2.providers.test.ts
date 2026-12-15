import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderProfile } from '../../src/shared/types/index.js';
import { AnthropicProvider } from '../../src/extension/providers/AnthropicProvider.js';
import { GeminiProvider } from '../../src/extension/providers/GeminiProvider.js';
import { OllamaProvider } from '../../src/extension/providers/OllamaProvider.js';
import { OpenAICompatibleProvider } from '../../src/extension/providers/OpenAICompatibleProvider.js';
import { ProviderError } from '../../src/extension/providers/httpUtils.js';

function streamFromChunks(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 2 — AI Provider Adapters & Streaming', () => {
  const ollamaProfile: ProviderProfile = {
    id: 'ollama-local',
    name: 'Ollama (Local)',
    kind: 'ollama',
    baseUrl: 'http://localhost:11434',
    defaultModel: 'qwen2.5-coder:7b',
    apiKeyStored: false,
    requiresApiKey: false,
    timeoutMs: 10000,
    enabled: true,
  };

  it('streams NDJSON chunks from OllamaProvider and parses models on healthCheck', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          streamFromChunks([
            '{"message":{"content":"Hello "},"done":false}\n{"message":{"content":"wor',
            'ld!"},"done":true}\n',
          ]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [{ name: 'qwen2.5-coder:7b' }, { name: 'llama3.2:3b' }],
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const provider = new OllamaProvider(ollamaProfile);
    const deltas: string[] = [];
    const full = await provider.streamChat(
      { model: 'qwen2.5-coder:7b', messages: [{ role: 'user', content: 'hi' }] },
      (d) => deltas.push(d)
    );

    expect(full).toBe('Hello world!');
    expect(deltas).toEqual(['Hello ', 'world!']);

    const health = await provider.healthCheck();
    expect(health.ok).toBe(true);
    expect(health.models).toEqual(['qwen2.5-coder:7b', 'llama3.2:3b']);
  });

  it('streams SSE chunks from OpenAICompatibleProvider and handles 401 errors', async () => {
    const profile: ProviderProfile = {
      ...ollamaProfile,
      id: 'openai-cloud',
      name: 'OpenAI',
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      requiresApiKey: true,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          streamFromChunks([
            'data: {"choices":[{"delta":{"content":"const x"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":" = 42;"}}]}\n\ndata: [DONE]\n',
          ]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Incorrect API key' } }),
          { status: 401 }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const provider = new OpenAICompatibleProvider(profile, 'sk-test-123');
    const out = await provider.streamChat(
      { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'code' }] },
      () => {}
    );
    expect(out).toBe('const x = 42;');

    await expect(
      provider.chat({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'hi' }],
      })
    ).rejects.toMatchObject({
      name: 'ProviderError',
      code: 'AUTH_ERROR',
      statusCode: 401,
    });
  });

  it('streams SSE chunks from GeminiProvider using x-goog-api-key header', async () => {
    const profile: ProviderProfile = {
      ...ollamaProfile,
      id: 'gemini-cloud',
      name: 'Google Gemini',
      kind: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultModel: 'gemini-2.5-flash',
      requiresApiKey: true,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        streamFromChunks([
          'data: {"candidates":[{"content":{"parts":[{"text":"Gemini "}]}}]}\n\n',
          'data: {"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}\n\n',
        ]),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = new GeminiProvider(profile, 'AIzaTestKey1234567890');
    const out = await provider.streamChat(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] },
      () => {}
    );
    expect(out).toBe('Gemini OK');

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).not.toContain('AIzaTestKey');
    expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIzaTestKey1234567890'
    );
  });

  it('streams SSE chunks from AnthropicProvider', async () => {
    const profile: ProviderProfile = {
      ...ollamaProfile,
      id: 'anthropic-cloud',
      name: 'Anthropic',
      kind: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-sonnet-4-20250514',
      requiresApiKey: true,
    };

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        streamFromChunks([
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Claude "}}\n\n',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ready"}}\n\n',
        ]),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = new AnthropicProvider(profile, 'sk-ant-test-123');
    const out = await provider.streamChat(
      {
        model: 'claude-sonnet-4-20250514',
        messages: [{ role: 'user', content: 'hi' }],
      },
      () => {}
    );
    expect(out).toBe('Claude ready');
  });

  it('aborts promptly when user cancels stream request', async () => {
    const controller = new AbortController();
    controller.abort();

    const provider = new OllamaProvider(ollamaProfile);
    await expect(
      provider.streamChat(
        {
          model: 'qwen2.5-coder:7b',
          messages: [{ role: 'user', content: 'hi' }],
          signal: controller.signal,
        },
        () => {}
      )
    ).rejects.toBeInstanceOf(ProviderError);
  });
});
