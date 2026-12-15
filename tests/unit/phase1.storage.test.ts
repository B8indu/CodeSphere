import { describe, expect, it, vi } from 'vitest';
import * as path from 'node:path';
import { StorageService } from '../../src/extension/storage/StorageService.js';
import {
  isExcludedRelativePath,
  resolveSafeWorkspacePath,
} from '../../src/extension/utils/pathSafety.js';
import { redactSecrets } from '../../src/extension/utils/logger.js';

function createMockExtensionContext() {
  const globalMap = new Map<string, unknown>();
  const workspaceMap = new Map<string, unknown>();
  const secretMap = new Map<string, string>();

  return {
    extensionUri: { fsPath: '/ext' },
    subscriptions: [],
    globalState: {
      get: <T>(k: string) => globalMap.get(k) as T | undefined,
      update: vi.fn(async (k: string, v: unknown) => {
        globalMap.set(k, v);
      }),
    },
    workspaceState: {
      get: <T>(k: string) => workspaceMap.get(k) as T | undefined,
      update: vi.fn(async (k: string, v: unknown) => {
        workspaceMap.set(k, v);
      }),
    },
    secrets: {
      get: vi.fn(async (k: string) => secretMap.get(k)),
      store: vi.fn(async (k: string, v: string) => {
        secretMap.set(k, v);
      }),
      delete: vi.fn(async (k: string) => {
        secretMap.delete(k);
      }),
    },
  };
}

describe('Phase 1 — StorageService & SecretStorage', () => {
  it('initializes default providers without hardcoding API keys', async () => {
    const ctx = createMockExtensionContext();
    const storage = new StorageService(ctx as never);

    const providers = await storage.getProviders();
    expect(providers.length).toBeGreaterThanOrEqual(5);
    expect(providers.map((p) => p.kind)).toEqual(
      expect.arrayContaining([
        'ollama',
        'openai-compatible',
        'openai',
        'gemini',
        'anthropic',
      ])
    );
    expect(providers.every((p) => p.apiKeyStored === false)).toBe(true);
  });

  it('stores API keys exclusively in SecretStorage and never in globalState', async () => {
    const ctx = createMockExtensionContext();
    const storage = new StorageService(ctx as never);
    const providers = await storage.getProviders();
    const openai = providers.find((p) => p.id === 'openai-cloud')!;

    await storage.saveProvider(openai, 'sk-secret-test-1234567890');
    const retrievedKey = await storage.getApiKey('openai-cloud');
    expect(retrievedKey).toBe('sk-secret-test-1234567890');

    const reloaded = await storage.getProviders();
    const updated = reloaded.find((p) => p.id === 'openai-cloud')!;
    expect(updated.apiKeyStored).toBe(true);

    const serializedGlobal = JSON.stringify(
      ctx.globalState.get('codesphere.providers')
    );
    expect(serializedGlobal).not.toContain('sk-secret-test-1234567890');
  });

  it('persists and manages conversation threads', async () => {
    const ctx = createMockExtensionContext();
    const storage = new StorageService(ctx as never);

    const initial = storage.getThreads();
    expect(initial).toHaveLength(1);

    const t2 = {
      id: 'thread-2',
      title: 'Refactor auth',
      createdAt: 100,
      updatedAt: 200,
      messages: [],
    };
    const updated = await storage.saveThread(t2);
    expect(updated.some((t) => t.id === 'thread-2')).toBe(true);

    const afterDelete = await storage.deleteThread('thread-2');
    expect(afterDelete.threads.some((t) => t.id === 'thread-2')).toBe(false);
  });
});

describe('Phase 1 — Path Safety & Secret Redaction', () => {
  it('blocks path traversal outside workspace root', () => {
    const root = path.resolve('/tmp/my-project');
    expect(resolveSafeWorkspacePath(root, 'src/index.ts')).toBe(
      path.resolve(root, 'src/index.ts')
    );
    expect(() => resolveSafeWorkspacePath(root, '../../etc/passwd')).toThrow(
      /outside the opened workspace/i
    );
  });

  it('excludes secrets, node_modules, dist, .git, and binaries', () => {
    expect(isExcludedRelativePath('.env')).toBe(true);
    expect(isExcludedRelativePath('.env.local')).toBe(true);
    expect(isExcludedRelativePath('.env.example')).toBe(false);
    expect(isExcludedRelativePath('node_modules/pkg/index.js')).toBe(true);
    expect(isExcludedRelativePath('.git/HEAD')).toBe(true);
    expect(isExcludedRelativePath('dist/extension.js')).toBe(true);
    expect(isExcludedRelativePath('assets/logo.png')).toBe(true);
    expect(isExcludedRelativePath('src/extension/extension.ts')).toBe(false);
  });

  it('redacts API keys in log lines', () => {
    const raw =
      'Request failed with Bearer sk-abcdefghijklmnop and AIzaSyDummyKey1234567890123';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain('sk-abcdefghijklmnop');
    expect(clean).not.toContain('AIzaSyDummyKey1234567890123');
    expect(clean).toContain('[REDACTED]');
  });
});
