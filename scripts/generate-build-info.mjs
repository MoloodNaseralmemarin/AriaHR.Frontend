#!/usr/bin/env node
/**
 * Writes `public/build-info.json` with the metadata of the bundle being built.
 *
 * The application version is read from the single source of truth (`package.json`)
 * and the deployment identity from the current git commit, so the Settings page
 * never hardcodes a version. The generated file is copied into the build output
 * by the Angular asset configuration and is intentionally git-ignored.
 *
 * Run through `npm run build:info`, or automatically through the `pre*` npm hooks.
 */
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readVersion() {
  try {
    const pkg = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8'));
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      return pkg.version.trim();
    }
  } catch {
    // Fall through to the neutral placeholder below.
  }
  return '0.0.0';
}

function readCommit() {
  const fromCi =
    process.env['GITHUB_SHA'] || process.env['BUILD_SOURCEVERSION'] || process.env['CI_COMMIT_SHA'];
  if (fromCi) {
    return fromCi.trim().slice(0, 7);
  }

  try {
    return execSync('git rev-parse --short HEAD', {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    // Not a git checkout (for example a source archive): omit the commit.
    return '';
  }
}

const buildInfo = {
  name: 'AriaHR',
  version: readVersion(),
  commit: readCommit(),
  buildTime: new Date().toISOString(),
};

const outputDir = resolve(projectRoot, 'public');
mkdirSync(outputDir, { recursive: true });
writeFileSync(resolve(outputDir, 'build-info.json'), `${JSON.stringify(buildInfo, null, 2)}\n`, 'utf8');

console.log(`[build-info] AriaHR v${buildInfo.version} (${buildInfo.commit || 'no commit'})`);
