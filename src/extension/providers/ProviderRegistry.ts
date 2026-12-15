import type { ProviderProfile } from '../../shared/types/index.js';
import type { StorageService } from '../storage/StorageService.js';
import { AnthropicProvider } from './AnthropicProvider.js';
import { GeminiProvider } from './GeminiProvider.js';
import { OllamaProvider } from './OllamaProvider.js';
import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';
import type { AIProvider } from './types.js';

export class ProviderRegistry {
  constructor(private readonly storage: StorageService) {}

  createProvider(profile: ProviderProfile, apiKey?: string): AIProvider {
    switch (profile.kind) {
      case 'ollama':
        return new OllamaProvider(profile, apiKey);
      case 'openai':
      case 'openai-compatible':
        return new OpenAICompatibleProvider(profile, apiKey);
      case 'gemini':
        return new GeminiProvider(profile, apiKey);
      case 'anthropic':
        return new AnthropicProvider(profile, apiKey);
    }
  }

  async resolveById(
    providerId: string,
    apiKeyOverride?: string
  ): Promise<{ provider: AIProvider; profile: ProviderProfile }> {
    const profiles = await this.storage.getProviders();
    const profile =
      profiles.find((p) => p.id === providerId) ?? profiles[0];
    if (!profile) {
      throw new Error('No AI provider profiles are configured.');
    }
    const storedKey = await this.storage.getApiKey(profile.id);
    const apiKey =
      apiKeyOverride !== undefined ? apiKeyOverride : storedKey;
    return {
      provider: this.createProvider(profile, apiKey),
      profile,
    };
  }

  async resolveChatProvider(): Promise<{
    provider: AIProvider;
    profile: ProviderProfile;
    model: string;
  }> {
    const profiles = await this.storage.getProviders();
    const routing = this.storage.getRouting(profiles);
    const { provider, profile } = await this.resolveById(
      routing.chatProviderId
    );
    return {
      provider,
      profile,
      model: routing.chatModel || profile.defaultModel,
    };
  }

  async resolveCompletionProvider(): Promise<{
    provider: AIProvider;
    profile: ProviderProfile;
    model: string;
  }> {
    const profiles = await this.storage.getProviders();
    const routing = this.storage.getRouting(profiles);
    const { provider, profile } = await this.resolveById(
      routing.completionProviderId
    );
    return {
      provider,
      profile,
      model: routing.completionModel || profile.defaultModel,
    };
  }
}
