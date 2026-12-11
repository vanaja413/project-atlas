#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'handover.json'), 'utf8'));
const q = (process.argv[2] || '').toLowerCase();
if (!q) { console.log(fs.readFileSync(path.join(__dirname, 'handover.md'), 'utf8')); process.exit(0); }
const matches = [...data.verifiedFacts, ...data.debunkedClaims].filter(x => JSON.stringify(x).toLowerCase().includes(q));
console.log(JSON.stringify(matches.length ? matches : data, null, 2));
