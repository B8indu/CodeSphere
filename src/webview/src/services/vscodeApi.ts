import type { WebviewToExtensionMessage } from '@shared/protocols/messages';

interface VsCodeApi {
  postMessage(message: WebviewToExtensionMessage): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

let cachedApi: VsCodeApi | null = null;

function getApi(): VsCodeApi {
  if (cachedApi) {
    return cachedApi;
  }
  if (typeof acquireVsCodeApi === 'function') {
    cachedApi = acquireVsCodeApi();
  } else {
    cachedApi = {
      postMessage: (msg) => {
        console.debug('[CodeSphere Webview Fallback]', msg);
      },
      getState: () => undefined,
      setState: () => undefined,
    };
  }
  return cachedApi;
}

export function postToExtension(message: WebviewToExtensionMessage): void {
  getApi().postMessage(message);
}
