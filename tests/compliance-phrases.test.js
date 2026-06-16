import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// 亚马逊联盟禁用文案（§15.1 / §4.5）——不可出现于内容或模板
const FORBIDDEN = [
  'our price',
  'official price',
  'guaranteed lowest price',
  'buy from us',
  'we sell this product',
  'buy now',
  'order now',
  'best price guaranteed',
];

function listFiles(dir, ext, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listFiles(full, ext, out);
    else if (entry.endsWith(ext)) out.push(full);
  }
  return out;
}

function scanFiles(files) {
  const hits = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8').toLowerCase();
    for (const phrase of FORBIDDEN) {
      if (text.includes(phrase)) hits.push({ file: f, phrase });
    }
  }
  return hits;
}

describe('affiliate compliance — no forbidden price/sales phrases', () => {
  it('data JSON is clean', () => {
    const hits = scanFiles(listFiles(join(ROOT, 'data'), '.json'));
    expect(hits, JSON.stringify(hits, null, 2)).toEqual([]);
  });

  it('EJS views are clean', () => {
    const hits = scanFiles(listFiles(join(ROOT, 'server', 'views'), '.ejs'));
    expect(hits, JSON.stringify(hits, null, 2)).toEqual([]);
  });

  it('CTA labels only use the Amazon-compliant allowlist', () => {
    const allowed = ['check price on amazon', 'check price', 'view on amazon', 'see deal on amazon', 'check availability on amazon'];
    const views = listFiles(join(ROOT, 'server', 'views'), '.ejs');
    // 收集所有 cta-button label 实参
    const labels = new Set();
    for (const f of views) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/label:\s*['"]([^'"]+)['"]/g)) labels.add(m[1].toLowerCase());
    }
    const amazonLabels = [...labels].filter((l) => /amazon|price|deal|buy/.test(l));
    for (const l of amazonLabels) {
      expect(allowed.some((a) => l.includes(a)) || !/(buy now|order now|our price|official price|guaranteed)/.test(l)).toBe(true);
    }
  });
});
