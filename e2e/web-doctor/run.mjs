#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { launchEdgeCdp } from './lib/cdp.mjs';
import { MockRouter } from './lib/mocks.mjs';
import { runBuildAndLint, startPreviewServer } from './lib/server.mjs';
import { getTier1Tests } from './tests/tier1.mjs';
import { getTier2Tests } from './tests/tier2.mjs';
import { getTier3Tests } from './tests/tier3.mjs';
import { getTier4Tests } from './tests/tier4.mjs';

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    screenshotsDir: null,
    skipBuildLint: false,
    baseUrl: null,
    filter: null,
    jsonOut: null,
    verbose: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tier' && argv[i + 1]) opts.tier = argv[++i];
    else if (a === '--screenshots-dir' && argv[i + 1]) opts.screenshotsDir = path.resolve(argv[++i]);
    else if (a === '--skip-build-lint') opts.skipBuildLint = true;
    else if (a === '--base-url' && argv[i + 1]) opts.baseUrl = argv[++i].replace(/\/+$/, '');
    else if (a === '--filter' && argv[i + 1]) opts.filter = argv[++i].toLowerCase();
    else if (a === '--json-out' && argv[i + 1]) opts.jsonOut = path.resolve(argv[++i]);
    else if (a === '--verbose') opts.verbose = true;
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: node e2e/web-doctor/run.mjs [--tier 1|2|3|4|all] [--screenshots-dir <path>] [--skip-build-lint] [--base-url <url>] [--filter <text>] [--json-out <path>] [--verbose]'
      );
      process.exit(0);
    }
  }
  return opts;
}

function selectTests(opts) {
  const all = [
    ...getTier1Tests(),
    ...getTier2Tests(),
    ...getTier3Tests(),
    ...getTier4Tests(),
  ];

  let selected = all;
  if (opts.tier !== 'all') {
    const tNum = Number(opts.tier);
    if (![1, 2, 3, 4].includes(tNum)) {
      throw new Error(`Invalid --tier "${opts.tier}". Expected 1|2|3|4|all.`);
    }
    selected = selected.filter((t) => t.tier === tNum);
  }
  if (opts.filter) {
    selected = selected.filter(
      (t) =>
        t.id.toLowerCase().includes(opts.filter) ||
        t.name.toLowerCase().includes(opts.filter) ||
        t.feature.toLowerCase().includes(opts.filter)
    );
  }
  return selected;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const tests = selectTests(opts);
  if (tests.length === 0) {
    console.error('No tests matched selection criteria.');
    process.exit(2);
  }

  let buildLintResults = null;
  if (!opts.skipBuildLint && !opts.baseUrl) {
    console.log('Running frontend/web-doctor lint & production build...');
    buildLintResults = runBuildAndLint({ verbose: opts.verbose });
    console.log(
      `  lint: ${buildLintResults.lint.ok ? 'PASS' : 'FAIL'} (${buildLintResults.lint.durationMs}ms), build: ${buildLintResults.build.ok ? 'PASS' : 'FAIL'} (${buildLintResults.build.durationMs}ms)`
    );
    if (!buildLintResults.build.ok) {
      console.error('Build failed; cannot launch vite preview:\n' + buildLintResults.build.output);
      process.exit(1);
    }
  }

  let server = null;
  let cdp = null;
  const startedAt = Date.now();
  const results = [];

  try {
    const baseUrl = opts.baseUrl
      ? opts.baseUrl
      : (server = await startPreviewServer({ verbose: opts.verbose })).baseUrl;
    console.log(`Preview server ready at ${baseUrl}`);

    cdp = await launchEdgeCdp({ verbose: opts.verbose });
    const mocks = new MockRouter();
    mocks.attach(cdp);

    console.log(`Executing ${tests.length} test(s) (tier=${opts.tier})...\n`);

    for (const test of tests) {
      mocks.reset();
      const t0 = Date.now();
      let status = 'PASS';
      let errorMsg = '';

      try {
        await test.run({
          cdp,
          mocks,
          baseUrl,
          screenshotsDir: opts.screenshotsDir,
          buildLintResults,
        });
      } catch (err) {
        status = 'FAIL';
        errorMsg = err?.message || String(err);
        if (opts.screenshotsDir) {
          await cdp.captureScreenshot(path.join(opts.screenshotsDir, `FAIL_${test.id}.png`)).catch(() => {});
        }
      }

      const durationMs = Date.now() - t0;
      results.push({
        id: test.id,
        tier: test.tier,
        feature: test.feature,
        name: test.name,
        status,
        durationMs,
        error: errorMsg || undefined,
      });

      const badge = status === 'PASS' ? 'PASS' : 'FAIL';
      console.log(`[${badge}] ${test.id} (${test.feature}) — ${test.name} (${durationMs}ms)`);
      if (status === 'FAIL') {
        console.log(`       -> ${errorMsg.split('\n')[0]}`);
        if (opts.verbose && errorMsg.includes('\n')) {
          console.log(errorMsg.split('\n').slice(1).map((l) => `          ${l}`).join('\n'));
        }
      }
    }
  } finally {
    if (cdp) await cdp.close();
    if (server) await server.stop();
  }

  const totalMs = Date.now() - startedAt;
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.length - passed;

  console.log('\n=== Per-Tier Summary ===');
  for (const tierNum of [1, 2, 3, 4]) {
    const tr = results.filter((r) => r.tier === tierNum);
    if (tr.length === 0) continue;
    const tp = tr.filter((r) => r.status === 'PASS').length;
    console.log(`  Tier ${tierNum}: ${tp}/${tr.length} passed, ${tr.length - tp} failed`);
  }

  console.log('\n=== Per-Feature Summary ===');
  const features = Array.from(new Set(results.map((r) => r.feature))).sort();
  for (const f of features) {
    const fr = results.filter((r) => r.feature === f);
    const fp = fr.filter((r) => r.status === 'PASS').length;
    console.log(`  ${f}: ${fp}/${fr.length} passed`);
  }

  console.log(`\nTotal: ${passed}/${results.length} passed, ${failed} failed in ${(totalMs / 1000).toFixed(2)}s`);

  if (opts.jsonOut) {
    fs.mkdirSync(path.dirname(opts.jsonOut), { recursive: true });
    fs.writeFileSync(
      opts.jsonOut,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          tier: opts.tier,
          total: results.length,
          passed,
          failed,
          durationMs: totalMs,
          buildLintResults,
          results,
        },
        null,
        2
      )
    );
  }

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal E2E runner error:', err);
  process.exit(2);
});
