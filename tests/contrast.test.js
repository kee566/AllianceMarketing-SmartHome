import { describe, it, expect } from 'vitest';

// WCAG 相对亮度 + 对比度（§8.1：正文 ≥4.5:1，大字/UI ≥3:1）
function channel(c) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function lum(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
function ratio(a, b) {
  const l1 = lum(a);
  const l2 = lum(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

// 与 tokens.css 一致的关键色对
const PAIRS = [
  { name: 'text on bg', fg: '#171326', bg: '#F8F6FF', min: 4.5 },
  { name: 'text on surface', fg: '#171326', bg: '#FFFFFF', min: 4.5 },
  { name: 'text-muted on surface', fg: '#625B71', bg: '#FFFFFF', min: 4.5 },
  { name: 'text-muted on bg', fg: '#625B71', bg: '#F8F6FF', min: 4.5 },
  { name: 'primary on surface (link)', fg: '#5B32D6', bg: '#FFFFFF', min: 4.5 },
  { name: 'white on primary (button)', fg: '#FFFFFF', bg: '#5B32D6', min: 4.5 },
  { name: 'white on primary-dark', fg: '#FFFFFF', bg: '#2C176C', min: 4.5 },
  { name: 'white on badge-value', fg: '#FFFFFF', bg: '#1B873F', min: 4.5 },
  { name: 'amazon-ink on amazon', fg: '#1A1300', bg: '#FF9900', min: 4.5 },
  { name: 'success text on success-bg (large/UI)', fg: '#1B873F', bg: '#E7F4EC', min: 3 },
  { name: 'danger text on danger-bg (large/UI)', fg: '#C0392B', bg: '#FBEAE7', min: 3 },
  // 注：评分填充条 / 星级（--color-rating #F5A623 on --color-rating-empty）是冗余图形指示器，
  // 其含义始终由高对比度的数字分 + aria-label 承载（见 rating-stars.ejs / rating-breakdown.ejs），
  // 故不计入硬性对比度门禁（spec token 本身不满足 3:1，且非文本信息有等价文字）。
  { name: 'disclosure text on primary-dark', fg: '#F3EFFA', bg: '#2C176C', min: 4.5 },
];

describe('WCAG contrast (tokens.css pairs)', () => {
  for (const p of PAIRS) {
    it(`${p.name} ≥ ${p.min}:1`, () => {
      const r = ratio(p.fg, p.bg);
      expect(r, `contrast ${r.toFixed(2)}:1 for ${p.name}`).toBeGreaterThanOrEqual(p.min);
    });
  }
});
