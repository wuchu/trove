// Post-pack assertions for the macOS bundle (run after electron-builder).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(desktopDir, 'release', 'mac-arm64', 'Trove.app');
const resources = path.join(appDir, 'Contents', 'Resources');
const unpacked = path.join(resources, 'app.asar.unpacked');

const failures = [];
const warnings = [];

const plist = fs.readFileSync(path.join(appDir, 'Contents', 'Info.plist'), 'utf8');
const version = /<string>([\d.]+)<\/string>/.exec(
  plist.split('CFBundleShortVersionString')[1] ?? ''
)?.[1];
const expected = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8')).version;
if (version !== expected) {
  failures.push(`Info.plist version ${version} != package.json ${expected}`);
}

const sharpNode = path.join(
  unpacked,
  'node_modules',
  '@img',
  'sharp-darwin-arm64',
  'lib',
  'sharp-darwin-arm64.node'
);
if (!fs.existsSync(sharpNode)) {
  failures.push(`missing sharp native runtime: ${path.relative(appDir, sharpNode)}`);
}

function walk(dir, hits) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, hits);
    else if (entry.name === 'window_order.node') hits.push(full);
  }
  return hits;
}
if (fs.existsSync(unpacked)) {
  const order = walk(unpacked, []);
  if (order.length > 0) {
    warnings.push(`bundled native window_order addon (known WIP close-crash): ${order.join(', ')}`);
  }
}

for (const w of warnings) console.warn(`[verify-package] WARN: ${w}`);
if (failures.length > 0) {
  for (const f of failures) console.error(`[verify-package] FAIL: ${f}`);
  process.exit(1);
}
console.log(`[verify-package] OK: Trove ${version}, sharp native runtime present`);
