import { expect, type Page } from '@playwright/test';

export interface Diagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  badResponses: string[];
  failedRequests: string[];
  glbOkCount: number;
}

export function attachDiagnostics(
  page: Page,
  baseURL?: string,
  options?: { ignoreRequestPattern?: RegExp; ignoreConsolePattern?: RegExp },
): Diagnostics {
  const originPrefix = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
  const diag: Diagnostics = {
    pageErrors: [],
    consoleErrors: [],
    badResponses: [],
    failedRequests: [],
    glbOkCount: 0,
  };

  page.on('pageerror', (err) => {
    diag.pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (options?.ignoreConsolePattern?.test(text)) return;
      diag.consoleErrors.push(text);
    }
  });

  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith(originPrefix)) return;
    if (options?.ignoreRequestPattern?.test(url)) return;
    if (res.status() >= 400) {
      diag.badResponses.push(`${res.status()} ${url}`);
    }
    if (/\.glb(?:\.gz)?$/.test(url) && res.status() === 200) {
      diag.glbOkCount += 1;
    }
  });

  page.on('requestfailed', (req) => {
    const url = req.url();
    if (!url.startsWith(originPrefix)) return;
    if (options?.ignoreRequestPattern?.test(url)) return;
    const errorText = req.failure()?.errorText ?? 'unknown';
    if (errorText === 'net::ERR_ABORTED') return;
    diag.failedRequests.push(`${errorText} ${url}`);
  });

  return diag;
}

export function assertCleanDiagnostics(diag: Diagnostics) {
  expect(diag.pageErrors, `Uncaught page errors: ${diag.pageErrors.join('; ')}`).toEqual([]);
  expect(diag.consoleErrors, `Console errors: ${diag.consoleErrors.join('; ')}`).toEqual([]);
  expect(diag.badResponses, `HTTP >=400 responses: ${diag.badResponses.join('; ')}`).toEqual([]);
  expect(diag.failedRequests, `Failed requests: ${diag.failedRequests.join('; ')}`).toEqual([]);
}
