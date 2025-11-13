#!/usr/bin/env node

/**
 * Omnis CLI
 * A universal wrapper to launch AI CLIs (Gemini, Claude, Grok, ChatGPT/OpenX)
 * Cross-platform (Linux, macOS, Windows)
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'config.json');

function loadConfig() {
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load omnis config.json:', err?.message || err);
    process.exit(1);
  }
}

function resolveAlias(target, config) {
  const t = config.targets[target];
  if (!t) return { name: target, def: null };
  if (t.aliasOf) {
    const actual = config.targets[t.aliasOf];
    return { name: t.aliasOf, def: actual || null };
  }
  return { name: target, def: t };
}

function isWindows() {
  return process.platform === 'win32';
}

function findExecutable(cmd) {
  // On Windows, spawn will resolve .cmd/.exe in PATH automatically
  // but we do a quick which/where to offer precise messaging
  return new Promise((resolve) => {
    const whichCmd = isWindows() ? 'where' : 'which';
    const child = spawn(whichCmd, [cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
    let found = '';
    child.stdout.on('data', (d) => (found += d.toString()));
    child.on('close', (code) => {
      resolve(code === 0 && found.trim().length > 0);
    });
    child.on('error', () => resolve(false));
  });
}

function listExecutables(cmd) {
  // Return all matching executables in PATH for the command
  return new Promise((resolve) => {
    const results = [];
    if (isWindows()) {
      const child = spawn('where', [cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', (d) => (out += d.toString()));
      child.on('close', (code) => {
        if (code === 0) {
          resolve(out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
        } else {
          resolve([]);
        }
      });
      child.on('error', () => resolve([]));
    } else {
      // Prefer `which -a`, fallback to single `which`
      const tryWhichA = spawn('which', ['-a', cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      tryWhichA.stdout.on('data', (d) => (out += d.toString()));
      tryWhichA.on('close', (code) => {
        if (code === 0 && out.trim()) {
          resolve(out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
        } else {
          const child = spawn('which', [cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
          let one = '';
          child.stdout.on('data', (d) => (one += d.toString()));
          child.on('close', (c) => {
            resolve(c === 0 && one.trim() ? [one.trim()] : []);
          });
          child.on('error', () => resolve([]));
        }
      });
      tryWhichA.on('error', () => resolve([]));
    }
  });
}

function getAliasRealPathFor(cmd) {
  // Real path to Omnis' own alias wrapper for this cmd
  const aliasFile = path.join(__dirname, 'aliases', `${cmd}.js`);
  try {
    return fs.realpathSync(aliasFile);
  } catch {
    return null;
  }
}

async function resolveRealExecutablePath(cmd) {
  const candidates = await listExecutables(cmd);
  if (candidates.length === 0) return null;
  const aliasReal = getAliasRealPathFor(cmd);
  for (const p of candidates) {
    try {
      const real = fs.realpathSync(p);
      // Skip our own direct alias file path
      if (aliasReal && real === aliasReal) continue;

      // Skip Windows/npm shims that launch our alias file
      const ext = path.extname(real).toLowerCase();
      if (isWindows() && (ext === '.cmd' || ext === '.bat' || ext === '.ps1')) {
        try {
          const text = fs.readFileSync(real, 'utf8');
          // If the shim references our package root (rootDir), it's our own alias.
          if (text.includes(rootDir.replace(/\\/g, '\\\\'))) {
            continue;
          }
        } catch {
          // If unreadable, fall through and try it anyway
        }
      }

      return p; // use the first candidate that doesn't point back to Omnis
    } catch {
      // ignore
    }
  }
  // All matches point to our own alias; return null to signal collision
  return null;
}

function spawnInteractive(cmd, args) {
  const child = spawn(cmd, args, {
    stdio: 'inherit',
    shell: false,
  });

  child.on('exit', (code, signal) => {
    if (signal) process.exit(1);
    process.exit(code ?? 0);
  });

  child.on('error', (err) => {
    console.error(`Failed to start ${cmd}:`, err.message);
    process.exit(1);
  });
}

function getCandidates(targetKey, targetDef) {
  const list = Array.isArray(targetDef.commands) && targetDef.commands.length
    ? targetDef.commands
    : [targetDef.command || targetKey];
  return Array.from(new Set(list.filter(Boolean)));
}

async function resolveAnyNonAliasExecutable(candidates) {
  for (const c of candidates) {
    const real = await resolveRealExecutablePath(c);
    if (real) return { cmd: c, path: real };
  }
  return null;
}

async function ensureInstalled(targetKey, targetDef) {
  // Try to detect a usable non-alias executable; otherwise offer to install
  const candidates = getCandidates(targetKey, targetDef);
  const resolved = await resolveAnyNonAliasExecutable(candidates);
  if (resolved) return true;

  const pretty = targetDef.friendlyName || targetKey;
  const pkg = targetDef.install?.npm;

  console.error(`${pretty} not found in your PATH.`);
  if (pkg) {
    console.error(`You can install it with: npm install -g ${pkg}`);
    // Try a best-effort auto-install if running with enough privileges
    const auto = process.env.OMNIS_AUTO_INSTALL !== '0';
    if (auto) {
      console.error('Attempting automatic installation...');
      try {
        await new Promise((resolve, reject) => {
          const child = spawn('npm', ['install', '-g', pkg], { stdio: 'inherit', shell: isWindows() });
          child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`npm exit code ${code}`))));
          child.on('error', reject);
        });
        console.error(`${pretty} installed successfully.`);
        return true;
      } catch (e) {
        console.error(`Automatic install failed: ${e.message}`);
      }
    }
  } else {
    console.error('No automatic installer configured.');
  }
  return false;
}

async function main(argv) {
  const config = loadConfig();
  const [, , maybeTarget, ...rest] = argv;

  if (!maybeTarget || maybeTarget === 'help' || maybeTarget === '--help' || maybeTarget === '-h') {
    console.log('Omnis - universal AI CLI wrapper');
    console.log('Usage:');
    console.log('  omnis <target> [args...]');
    console.log('Targets:');
    Object.entries(config.targets).forEach(([k, v]) => {
      const label = v.aliasOf ? `${k} (alias of ${v.aliasOf})` : k;
      console.log(`  - ${label}`);
    });
    process.exit(0);
  }

  const { name: targetKey, def: targetDef } = resolveAlias(maybeTarget, config);
  if (!targetDef) {
    console.error(`Unknown target: ${maybeTarget}`);
    process.exit(1);
  }

  const candidates = getCandidates(targetKey, targetDef);
  const ok = await ensureInstalled(targetKey, targetDef);
  if (!ok) {
    const pretty = targetDef.friendlyName || targetKey;
    const suggestion = targetDef.install?.npm ? `npm install -g ${targetDef.install.npm}` : 'refer to documentation of the target CLI';
    console.error(`${pretty} not found. Please install it using ${suggestion} or let Omnis handle it automatically.`);
    process.exit(1);
  }

  // Preflight env variables if configured
  const requiredAll = Array.isArray(targetDef.env) ? targetDef.env : [];
  const requiredAny = Array.isArray(targetDef.envAny) ? targetDef.envAny : [];
  const missingAll = requiredAll.filter((k) => !process.env[k]);
  let missingAny = [];
  if (requiredAny.length && !requiredAny.some((k) => process.env[k])) {
    missingAny = requiredAny.slice();
  }
  if (missingAll.length || missingAny.length) {
    const pretty = targetDef.friendlyName || targetKey;
    console.error(`[omnis] ${pretty} may need environment variables:`);
    if (missingAll.length) console.error(`  - Missing: ${missingAll.join(', ')}`);
    if (missingAny.length) console.error(`  - Provide one of: ${missingAny.join(', ')}`);
  }

  // Choose a real executable path from candidates that is not our own alias
  const chosen = await resolveAnyNonAliasExecutable(candidates);
  if (chosen) {
    spawnInteractive(chosen.path, rest);
    return;
  }

  // If we couldn't resolve a non-Omnis executable path, warn about name collision.
  const pretty = targetDef.friendlyName || targetKey;
  console.error(
    `Potential name collision detected for target "${targetKey}". The Omnis alias may shadow the real ${pretty} binary in PATH.`
  );
  console.error(
    'Try one of the following:\n' +
      `  - Run via "node ${path.relative(process.cwd(), path.join(__dirname, 'omnis.js'))} ${targetKey} ..."\n` +
      `  - Ensure the target CLI is installed (e.g. npm i -g ${targetDef.install?.npm || '<package>'}) and earlier in PATH\n` +
      '  - Or temporarily disable Omnis aliases by removing them from PATH\n' +
      `  - Try an alternative command name: ${getCandidates(targetKey, targetDef).join(', ')}`
  );
  process.exit(1);
}

main(process.argv).catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
