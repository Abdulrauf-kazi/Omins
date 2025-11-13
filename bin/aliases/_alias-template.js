#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const omnis = path.resolve(__dirname, '..', 'omnis.js');

// Delegate to the main omnis CLI: `omnis <alias> ...args`
const alias = path.basename(process.argv[1], path.extname(process.argv[1]));
const args = [alias, ...process.argv.slice(2)];

spawn(process.execPath, [omnis, ...args], { stdio: 'inherit' });
