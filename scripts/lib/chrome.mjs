// Minimal headless-Chrome driver over the DevTools protocol (pipe transport) for the local
// render tools (npm run og, npm run thumbs). Needs Google Chrome (CHROME=… to override).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts Chrome, runs `fn(page)` with a fresh page of the given size, always cleans up. */
export async function withPage({ width, height, scale = 1, reducedMotion = false }, fn) {
  const profileDir = mkdtempSync(join(tmpdir(), 'render-chrome-'));
  const chrome = spawn(
    process.env.CHROME ?? 'google-chrome',
    ['--headless=new', '--no-first-run', '--hide-scrollbars', '--enable-unsafe-swiftshader',
      `--user-data-dir=${profileDir}`, `--window-size=${width},${height}`, '--remote-debugging-pipe', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );

  // JSON messages separated by a NUL byte.
  let nextId = 0;
  let buffer = '';
  const pending = new Map();
  const waiters = [];
  chrome.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        for (const w of waiters.filter((w) => w.method === msg.method)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(msg.params);
        }
      }
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  const event = (method) => new Promise((resolve) => waiters.push({ method, resolve }));

  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    if (reducedMotion) {
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    }
    const page = {
      call,
      async goto(url) {
        const loaded = event('Page.loadEventFired');
        await call('Page.navigate', { url });
        await loaded;
      },
      async eval(expression) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      addStyle(css) {
        return this.eval(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(css)} }))`);
      },
      /** Polls `expression` until truthy (or the timeout passes). */
      async waitFor(expression, timeout = 10000) {
        for (let t = 0; t < timeout; t += 250) {
          if (await this.eval(expression)) return true;
          await sleep(250);
        }
        throw new Error(`timed out waiting for ${expression}`);
      },
      /** PNG of the viewport, or of a CSS-pixel clip {x, y, width, height}. */
      async screenshot(clip) {
        const { data } = await call('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true } : {}) });
        return Buffer.from(data, 'base64');
      },
    };
    return await fn(page);
  } finally {
    chrome.kill();
    await sleep(300);
    rmSync(profileDir, { recursive: true, force: true });
  }
}
