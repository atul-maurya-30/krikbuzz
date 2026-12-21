import fs from 'node:fs';
import path from 'node:path';

const stylesDir = path.resolve('client/src/styles');
const files = fs.readdirSync(stylesDir).filter((f) => f.endsWith('.css'));
const errors = [];

for (const file of files) {
  const fullPath = path.join(stylesDir, file);
  const raw = fs.readFileSync(fullPath, 'utf8');
  // Strip comments
  const content = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Every CSS custom property definition must start with --kb-
  for (const match of content.matchAll(/(?:^|[;{\s])(--[a-zA-Z0-9_-]+)\s*:/g)) {
    if (!match[1].startsWith('--kb-')) {
      errors.push(`${file}: unprefixed CSS variable "${match[1]}"`);
    }
  }

  // 2. Every @keyframes name must start with kb-
  for (const match of content.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)/g)) {
    if (!match[1].startsWith('kb-')) {
      errors.push(`${file}: unprefixed @keyframes "${match[1]}"`);
    }
  }

  // 3. Every class selector must start with .kb-
  for (const match of content.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
    const cls = match[1];
    // Ignore decimal numbers like 0.5rem
    if (/^\d/.test(cls)) continue;
    if (!cls.startsWith('kb-')) {
      errors.push(`${file}: unprefixed CSS class ".${cls}"`);
    }
  }
}

if (errors.length > 0) {
  console.error('CSS kb- prefix check FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`CSS kb- prefix check PASSED across ${files.length} file(s).`);
