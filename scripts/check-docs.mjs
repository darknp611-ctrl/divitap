import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignoredDirectories = new Set([
  '.git',
  '.claude',
  'node_modules',
  '.dev',
  'test-results',
  'graphify-out',
  'build',
  '.expo',
  '.gradle',
  '.cxx',
  'android',
  'ios',
  '.temp',
]);

const markdownFiles = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) continue;
      walk(path.join(directory, entry.name));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      markdownFiles.push(path.join(directory, entry.name));
    }
  }
}

walk(root);

const errors = [];
let linkCount = 0;

for (const file of markdownFiles) {
  const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const linkPattern = /!?\[[^\]]*\]\(([^)]+)\)/g;
  let match;

  while ((match = linkPattern.exec(text)) !== null) {
    let target = match[1].trim();

    if (target.startsWith('<') && target.includes('>')) {
      target = target.slice(1, target.indexOf('>'));
    } else {
      target = target.replace(/\s+["'][^"']*["']$/, '');
    }

    if (!target || target.startsWith('#')) continue;
    if (/^(https?:|mailto:|tel:|data:)/i.test(target)) continue;

    target = target.split('#')[0].split('?')[0];
    if (!target) continue;

    linkCount += 1;

    let decoded = target;
    try {
      decoded = decodeURIComponent(target);
    } catch {
      // Keep the original target so the error message is readable.
    }

    const resolved = decoded.startsWith('/')
      ? path.join(root, decoded)
      : path.resolve(path.dirname(file), decoded);

    if (!fs.existsSync(resolved)) {
      const line = text.slice(0, match.index).split('\n').length;
      errors.push(`${path.relative(root, file)}:${line} -> ${target}`);
    }
  }
}

const docsDirectory = path.join(root, 'docs');
for (const entry of fs.readdirSync(docsDirectory, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const readme = path.join(docsDirectory, entry.name, 'README.md');
  if (!fs.existsSync(readme)) {
    errors.push(`docs/${entry.name}/README.md is missing`);
  }
}

if (errors.length > 0) {
  console.error(`Documentation check failed: ${errors.length} problem(s).`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Documentation check passed: ${markdownFiles.length} files, ${linkCount} relative links.`);
