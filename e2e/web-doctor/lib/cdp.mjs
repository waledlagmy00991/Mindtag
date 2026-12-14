import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { killProcessTree } from './server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_EDGE_PATHS = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/chromium',
].filter(Boolean);

export function resolveEdgePath() {
  for (const p of DEFAULT_EDGE_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `Microsoft Edge executable not found. Checked: ${DEFAULT_EDGE_PATHS.join(', ')}. Set EDGE_PATH env var.`
  );
}

export class CdpClient {
  constructor({ ws, edgeProcess, userDataDir, verbose = false }) {
    this.ws = ws;
    this.edgeProcess = edgeProcess;
    this.userDataDir = userDataDir;
    this.verbose = verbose;
    this.nextId = 1;
    this.pending = new Map();
    this.eventHandlers = new Map();
    this.seedScriptId = null;

    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
    this.dialogs = [];
    this.nextDialogAccept = true;
    this.ignoredHttpErrorMatcher = null;

    this._attachWsListeners();
  }

  _attachWsListeners() {
    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
      } catch {
        return;
      }

      if (msg.id !== undefined) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method} error: ${msg.error.message} (${msg.error.code})`));
          } else {
            entry.resolve(msg.result || {});
          }
        }
        return;
      }

      if (msg.method) {
        const handlers = this.eventHandlers.get(msg.method);
        if (handlers) {
          for (const handler of handlers) {
            try {
              Promise.resolve(handler(msg.params || {})).catch((err) => {
                if (this.verbose) console.error(`[CDP handler error for ${msg.method}]`, err);
              });
            } catch (err) {
              if (this.verbose) console.error(`[CDP sync handler error for ${msg.method}]`, err);
            }
          }
        }
      }
    });

    this.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = (params.args || [])
          .map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type))
          .join(' ');
        this.consoleErrors.push(text);
      }
    });

    this.on('Runtime.exceptionThrown', (params) => {
      const ex = params.exceptionDetails || {};
      const desc = ex.exception?.description || ex.text || 'Uncaught exception';
      this.pageErrors.push(desc);
    });

    this.on('Network.responseReceived', (params) => {
      const resp = params.response || {};
      const url = resp.url || '';
      const status = resp.status || 0;
      if (url.startsWith('http://127.0.0.1:') && status >= 400) {
        if (this.ignoredHttpErrorMatcher && this.ignoredHttpErrorMatcher(url, status)) {
          return;
        }
        this.httpErrors.push({ url, status, statusText: resp.statusText || '' });
      }
    });

    this.on('Page.javascriptDialogOpening', async (params) => {
      this.dialogs.push({ type: params.type, message: params.message });
      const accept = this.nextDialogAccept;
      this.nextDialogAccept = true;
      try {
        await this.send('Page.handleJavaScriptDialog', { accept });
      } catch {
        // ignore if page navigated
      }
    });
  }

  on(method, handler) {
    if (!this.eventHandlers.has(method)) {
      this.eventHandlers.set(method, new Set());
    }
    this.eventHandlers.get(method).add(handler);
    return () => this.eventHandlers.get(method)?.delete(handler);
  }

  send(method, params = {}) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open (state=${this.ws.readyState}) for ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout waiting for ${method}`));
        }
      }, 15000);
      this.pending.set(id, {
        method,
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  clearDiagnostics() {
    this.consoleErrors = [];
    this.pageErrors = [];
    this.httpErrors = [];
    this.dialogs = [];
    this.ignoredHttpErrorMatcher = null;
  }

  setNextDialogAccept(accept) {
    this.nextDialogAccept = Boolean(accept);
  }

  setIgnoredHttpErrorMatcher(fn) {
    this.ignoredHttpErrorMatcher = fn;
  }

  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 768,
    });
  }

  /**
   * Configure initial storage seed before page scripts execute.
   * Passing null clears the respective key so tests remain completely isolated.
   */
  async seedStorage({ auth = null, theme = 'dark', lang = 'en', browserDeviceId = 'e2e-device-1' } = {}) {
    if (this.seedScriptId) {
      await this.send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: this.seedScriptId,
      }).catch(() => {});
      this.seedScriptId = null;
    }

    const source = `(() => {
      try {
        sessionStorage.clear();
        localStorage.clear();
        ${theme !== null ? `localStorage.setItem('mindtag_theme', ${JSON.stringify(theme)});` : ''}
        ${lang !== null ? `localStorage.setItem('mindtag_lang', ${JSON.stringify(lang)});` : ''}
        ${browserDeviceId ? `localStorage.setItem('mindtag-browser-device-id', ${JSON.stringify(browserDeviceId)});` : ''}
        ${auth !== null ? `sessionStorage.setItem('mindtag-auth-v1', ${JSON.stringify(JSON.stringify(auth))});` : ''}
      } catch (_) {}
    })();`;

    const res = await this.send('Page.addScriptToEvaluateOnNewDocument', { source });
    this.seedScriptId = res.identifier;

    // Also update current document storage if already on origin
    await this.evalInPage(
      ({ authVal, themeVal, langVal, devId }) => {
        try {
          sessionStorage.clear();
          localStorage.clear();
          if (themeVal !== null) localStorage.setItem('mindtag_theme', themeVal);
          if (langVal !== null) localStorage.setItem('mindtag_lang', langVal);
          if (devId) localStorage.setItem('mindtag-browser-device-id', devId);
          if (authVal !== null) sessionStorage.setItem('mindtag-auth-v1', JSON.stringify(authVal));
        } catch {
          // ignore on about:blank
        }
      },
      { authVal: auth, themeVal: theme, langVal: lang, devId: browserDeviceId }
    ).catch(() => {});
  }

  async goto(url, { waitMs = 450 } = {}) {
    await this.send('Page.navigate', { url });
    if (url === 'about:blank') {
      await new Promise((r) => setTimeout(r, 30));
      return;
    }
    await this.waitForCondition(
      () =>
        (document.readyState === 'interactive' || document.readyState === 'complete') &&
        Boolean(document.querySelector('#root')?.children.length),
      undefined,
      10000
    );
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  }

  async navigateHash(baseUrl, hashPath, { waitMs = 450, fresh = true } = {}) {
    const cleaned = String(hashPath || '').replace(/^\/?#?\/?/, '');
    const normalized = `#/${cleaned}`;
    if (fresh) {
      await this.goto('about:blank', { waitMs: 0 });
    }
    await this.goto(`${baseUrl}/${normalized}`, { waitMs });
  }

  async evalInPage(fn, ...args) {
    const serializedArgs = args.map((a) => JSON.stringify(a)).join(', ');
    const expression = `(${fn.toString()})(${serializedArgs})`;
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const msg = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception';
      throw new Error(`evalInPage failed: ${msg}`);
    }
    return res.result?.value;
  }

  async waitForCondition(fn, arg = undefined, timeoutMs = 8000, pollMs = 80) {
    const deadline = Date.now() + timeoutMs;
    let lastErr;
    while (Date.now() < deadline) {
      try {
        const ok = await this.evalInPage(fn, arg);
        if (ok) return true;
      } catch (err) {
        lastErr = err;
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
    throw new Error(`Timed out waiting for condition (${timeoutMs}ms)${lastErr ? `: ${lastErr.message}` : ''}`);
  }

  async waitForSelector(selector, { timeoutMs = 8000, visible = true } = {}) {
    await this.waitForCondition(
      ({ sel, vis }) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        if (!vis) return true;
        const rect = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      },
      { sel: selector, vis: visible },
      timeoutMs
    );
  }

  async waitForText(text, { timeoutMs = 8000 } = {}) {
    await this.waitForCondition(
      (needle) => (document.body?.innerText || '').includes(needle),
      text,
      timeoutMs
    );
  }

  async clickSelector(selector) {
    await this.waitForSelector(selector);
    const clicked = await this.evalInPage((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      el.click();
      return true;
    }, selector);
    if (!clicked) throw new Error(`Element not found for clickSelector: ${selector}`);
  }

  async clickByText(selector, textPattern, { index = 0 } = {}) {
    const isRegex = textPattern instanceof RegExp;
    const pat = isRegex ? textPattern.source : textPattern;
    const flags = isRegex ? textPattern.flags : '';
    await this.waitForCondition(
      ({ sel, pattern, rxFlags, isRx, idx }) => {
        const rx = isRx ? new RegExp(pattern, rxFlags) : null;
        const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
          const txt = (el.innerText || el.textContent || '').trim();
          return rx ? rx.test(txt) : txt.includes(pattern);
        });
        return els.length > idx;
      },
      { sel: selector, pattern: pat, rxFlags: flags, isRx: isRegex, idx: index },
      8000
    );

    const ok = await this.evalInPage(
      ({ sel, pattern, rxFlags, isRx, idx }) => {
        const rx = isRx ? new RegExp(pattern, rxFlags) : null;
        const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
          const txt = (el.innerText || el.textContent || '').trim();
          return rx ? rx.test(txt) : txt.includes(pattern);
        });
        const target = els[idx];
        if (!target) return false;
        target.scrollIntoView({ block: 'center', inline: 'center' });
        target.click();
        return true;
      },
      { sel: selector, pattern: pat, rxFlags: flags, isRx: isRegex, idx: index }
    );
    if (!ok) throw new Error(`clickByText failed for ${selector} matching ${textPattern}`);
  }

  async fillInput(selector, value, { index = 0 } = {}) {
    await this.waitForSelector(selector);
    const ok = await this.evalInPage(
      ({ sel, val, idx }) => {
        const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        const el = els[idx];
        if (!el) return false;
        const tag = el.tagName.toLowerCase();
        const proto =
          tag === 'textarea'
            ? window.HTMLTextAreaElement.prototype
            : tag === 'select'
              ? window.HTMLSelectElement.prototype
              : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      { sel: selector, val: String(value), idx: index }
    );
    if (!ok) throw new Error(`fillInput failed for ${selector} [${index}]`);
  }

  async selectOption(selector, value, { index = 0 } = {}) {
    await this.fillInput(selector, value, { index });
  }

  async setFileInputCsv(selector, filename, csvContent) {
    await this.waitForSelector(selector, { visible: false });
    await this.evalInPage(
      ({ sel, name, text }) => {
        const input = document.querySelector(sel);
        if (!input) throw new Error('File input not found: ' + sel);
        const dt = new DataTransfer();
        const file = new File([text], name, { type: 'text/csv' });
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
      { sel: selector, name: filename, text: csvContent }
    );
  }

  async pressKey(key) {
    const keyMap = {
      Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
      Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
    };
    const spec = keyMap[key] || { key, code: key };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...spec });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...spec });
  }

  async captureScreenshot(filePath) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
  }

  async close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    killProcessTree(this.edgeProcess);
    // Give Edge a brief moment to release file locks before removing profile dir
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(this.userDataDir, { recursive: true, force: true });
    } catch {
      // ignore lock remnants
    }
  }
}

export async function launchEdgeCdp({ verbose = false } = {}) {
  const edgePath = resolveEdgePath();
  const baseTmp = process.env.E2E_TMP_DIR || path.resolve(__dirname, '..', '.tmp');
  const userDataDir = path.join(baseTmp, `edge-profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--window-size=1280,800',
    'about:blank',
  ];

  const edgeProcess = spawn(edgePath, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  edgeProcess.stderr?.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  const devToolsFile = path.join(userDataDir, 'DevToolsActivePort');
  const deadline = Date.now() + 15000;
  let port = 0;

  while (Date.now() < deadline) {
    if (edgeProcess.exitCode !== null) {
      throw new Error(`Edge exited early (${edgeProcess.exitCode}): ${stderrBuf}`);
    }
    const match = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (match) {
      port = Number(match[1]);
      break;
    }
    if (fs.existsSync(devToolsFile)) {
      const content = fs.readFileSync(devToolsFile, 'utf8').trim();
      const firstLine = content.split(/\r?\n/)[0];
      if (/^\d+$/.test(firstLine)) {
        port = Number(firstLine);
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 80));
  }

  if (!port) {
    killProcessTree(edgeProcess);
    throw new Error(`Timed out waiting for Edge DevTools port. stderr:\n${stderrBuf}`);
  }

  let pageWsUrl = '';
  const listDeadline = Date.now() + 8000;
  while (Date.now() < listDeadline) {
    try {
      const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) {
        pageWsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 80));
  }

  if (!pageWsUrl) {
    killProcessTree(edgeProcess);
    throw new Error(`Failed to find page target from Edge CDP on port ${port}`);
  }

  const ws = new WebSocket(pageWsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out connecting CDP WebSocket')), 8000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`CDP WebSocket error: ${err?.message || 'unknown'}`));
    });
  });

  const cdp = new CdpClient({ ws, edgeProcess, userDataDir, verbose });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');
  await cdp.send('Network.enable');
  await cdp.send('Fetch.enable', {
    patterns: [{ urlPattern: 'http://127.0.0.1:*/*' }],
  });

  return cdp;
}
