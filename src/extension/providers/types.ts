import type {
  ProviderHealthResult,
  ProviderKind,
} from '../../shared/types/index.js';

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequestOptions {
  model: string;
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface CompletionRequestOptions {
  model: string;
  prefix: string;
  suffix: string;
  language: string;
  filePath: string;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface AIProvider {
  readonly kind: ProviderKind;
  chat(options: ChatRequestOptions): Promise<string>;
  streamChat(
    options: ChatRequestOptions,
    onDelta: (chunk: string) => void
  ): Promise<string>;
  completeCode(options: CompletionRequestOptions): Promise<string>;
  healthCheck(): Promise<ProviderHealthResult>;
  listModels(): Promise<string[]>;
}
