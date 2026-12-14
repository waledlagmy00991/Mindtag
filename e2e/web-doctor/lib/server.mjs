import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..');
export const WEB_DOCTOR_DIR = path.join(WORKSPACE_ROOT, 'frontend', 'web-doctor');

/**
 * Find an available ephemeral TCP port on 127.0.0.1.
 */
export function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => {
        if (port > 0) resolve(port);
        else reject(new Error('Failed to allocate a free TCP port'));
      });
    });
  });
}

/**
 * Run `npm run lint` and `npm run build` in `frontend/web-doctor`.
 */
export function runBuildAndLint({ verbose = false } = {}) {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const results = {};

  for (const script of ['lint', 'build']) {
    const startedAt = Date.now();
    const res = spawnSync(npmCmd, ['run', script], {
      cwd: WEB_DOCTOR_DIR,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      maxBuffer: 10 * 1024 * 1024,
    });
    const durationMs = Date.now() - startedAt;
    const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    if (verbose && output) {
      console.log(`[${script}] (${durationMs}ms):\n${output}`);
    }
    results[script] = {
      ok: res.status === 0,
      exitCode: res.status ?? -1,
      durationMs,
      output,
    };
  }

  return results;
}

/**
 * Kill a child process cleanly on Windows or POSIX.
 */
export function killProcessTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Start `vite preview` on an ephemeral free port and wait until HTTP 200 ready.
 */
export async function startPreviewServer({ verbose = false, timeoutMs = 20000 } = {}) {
  const port = await findFreePort();
  const viteBin = path.join(WEB_DOCTOR_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: WEB_DOCTOR_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    const text = chunk.toString();
    logs += text;
    if (verbose) process.stdout.write(`[vite-preview] ${text}`);
  });
  child.stderr?.on('data', (chunk) => {
    const text = chunk.toString();
    logs += text;
    if (verbose) process.stderr.write(`[vite-preview] ${text}`);
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`vite preview exited early with code ${child.exitCode}:\n${logs}`);
    }
    try {
      const resp = await fetch(baseUrl, { signal: AbortSignal.timeout(1000) });
      if (resp.status === 200) {
        return {
          baseUrl,
          port,
          stop: async () => {
            killProcessTree(child);
          },
        };
      }
    } catch {
      // server not listening yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  killProcessTree(child);
  throw new Error(`Timed out waiting for vite preview at ${baseUrl}:\n${logs}`);
}
