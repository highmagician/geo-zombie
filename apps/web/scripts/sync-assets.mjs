import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appRoot, '..', '..');
const pub = path.join(appRoot, 'public');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source directory: ${src}`);
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function copyFile(src, dest) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing source file: ${src}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

copyDir(path.join(repoRoot, 'test', 'models'), path.join(pub, 'models'));
copyDir(path.join(repoRoot, 'test', 'audio'), path.join(pub, 'audio'));
copyDir(path.join(repoRoot, 'test', 'icons'), path.join(pub, 'icons'));
copyFile(path.join(repoRoot, 'test', 'lib', 'GLTFLoader.js'), path.join(pub, 'vendor', 'GLTFLoader.js'));
copyFile(path.join(repoRoot, 'test', 'lib', 'SkeletonUtils.js'), path.join(pub, 'vendor', 'SkeletonUtils.js'));
copyFile(path.join(repoRoot, 'lib', 'fps-raid.css'), path.join(pub, 'fps-raid.css'));

console.log('Synced static game assets into apps/web/public/.');
