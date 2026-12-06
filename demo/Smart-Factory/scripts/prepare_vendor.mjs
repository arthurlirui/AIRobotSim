// Copy the Three.js runtime from node_modules into ./vendor so the demo runs
// fully offline and can be dropped into the project site as-is.
// Runs automatically after `npm install` (postinstall).

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const threeDir = join(root, 'node_modules', 'three');
const vendorDir = join(root, 'vendor');

function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src)) {
    const srcPath = join(src, entry);
    const dstPath = join(dst, entry);
    if (statSync(srcPath).isDirectory()) copyTree(srcPath, dstPath);
    else copyFileSync(srcPath, dstPath);
  }
}

mkdirSync(vendorDir, { recursive: true });
copyFileSync(join(threeDir, 'build', 'three.module.js'), join(vendorDir, 'three.module.js'));
// three.module.js re-exports from three.core.js since r167 — keep it alongside.
if (existsSync(join(threeDir, 'build', 'three.core.js'))) {
  copyFileSync(join(threeDir, 'build', 'three.core.js'), join(vendorDir, 'three.core.js'));
}
copyTree(join(threeDir, 'examples', 'jsm', 'controls'), join(vendorDir, 'addons', 'controls'));
console.log('[ok] vendor/three.module.js + vendor/addons/controls ready');
