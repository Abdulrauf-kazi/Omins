#!/usr/bin/env node

/**
 * Postinstall script: best-effort check/install of target CLIs.
 * Runs on npm install -g omnis-cli
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'config.json');

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return { targets: {} };
  }
}

function isWindows() { return process.platform === 'win32'; }

function which(cmd) {
  return new Promise((resolve) => {
    const child = spawn(isWindows() ? 'where' : 'which', [cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
    child.on('close', (code) => resolve(code === 0));
    child.on('error', () => resolve(false));
  });
}

async function ensure(pkg) {
  if (!pkg) return false;
  return new Promise((resolve) => {
    const child = spawn('npm', ['install', '-g', pkg], { stdio: 'inherit', shell: isWindows() });
    child.on('close', (code) => resolve(code === 0));
    child.on('error', () => resolve(false));
  });
}

(async () => {
  const config = loadConfig();
  const entries = Object.entries(config.targets || {});
  if (entries.length === 0) process.exit(0);

  console.log('[omnis] Postinstall check for target CLIs...');
  for (const [key, def] of entries) {
    const real = def.aliasOf ? config.targets[def.aliasOf] : def;
    if (!real) continue;
    const cmd = real.command || key;
    const installed = await which(cmd);
    if (installed) {
      console.log(`[omnis] ✓ ${key} available: ${cmd}`);
      continue;
    }
    const pkg = real.install?.npm;
    if (pkg) {
      console.log(`[omnis] ${key} not found. Attempting install of ${pkg}...`);
      const ok = await ensure(pkg);
      if (!ok) {
        console.log(`[omnis] Could not auto-install ${pkg}. You can install it manually: npm install -g ${pkg}`);
      }
    } else {
      console.log(`[omnis] ${key} not found and no npm installer configured.`);
    }
  }
})();
