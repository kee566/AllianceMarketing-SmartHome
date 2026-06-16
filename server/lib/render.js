import MarkdownIt from 'markdown-it';

/**
 * render.js — 视图层辅助函数（SSR）。
 * - markdown-it 单例：html:false（防注入）+ linkify；链接统一加 rel="nofollow sponsored noopener"（联盟合规 + 安全）。
 * - 评分 / 细分条 / 星级 fill% 的纯函数，供 EJS 直接调用。
 * 所有函数对 undefined 入参安全降级。
 */

const mdInstance = new MarkdownIt({
  html: false, // 禁止原始 HTML 透传（XSS 边界）
  linkify: true,
  breaks: false,
  typographer: true,
});

// 联盟安全：所有外链 target=_blank + rel=nofollow sponsored noopener
const defaultLinkRender =
  mdInstance.renderer.rules.link_open ||
  function (tokens, idx, options, _env, self) {
    return self.renderToken(tokens, idx, options);
  };

mdInstance.renderer.rules.link_open = function (tokens, idx, options, env, self) {
  const token = tokens[idx];
  const setAttr = (name, value) => {
    const i = token.attrIndex(name);
    if (i < 0) token.attrPush([name, value]);
    else token.attrs[i][1] = value;
  };
  setAttr('target', '_blank');
  setAttr('rel', 'nofollow sponsored noopener');
  return defaultLinkRender(tokens, idx, options, env, self);
};

/** 渲染 markdown 块 → HTML（已转义，安全） */
export function md(str = '') {
  return mdInstance.render(String(str ?? ''));
}

/** 渲染 markdown 行内 → HTML */
export function mdInline(str = '') {
  return mdInstance.renderInline(String(str ?? ''));
}

/** 产品的 5 星评分（优先 rating_stars，否则由 rating_editorial /2 推导） */
export function productStars(product = {}) {
  if (product.rating_stars != null && product.rating_stars !== '') {
    const r = Number(product.rating_stars);
    if (Number.isFinite(r)) return r;
  }
  if (product.rating_editorial != null) {
    const r = Number(product.rating_editorial);
    if (Number.isFinite(r)) return r / 2;
  }
  return 0;
}

/** 星级 fill 百分比（0–100），用于半星 clip */
export function starPercent(rating) {
  const r = Number(rating);
  if (!Number.isFinite(r)) return 0;
  return Math.max(0, Math.min(100, (r / 5) * 100));
}

/** 细分条 fill 百分比（0–10 → 0–100） */
export function breakdownPercent(score) {
  const s = Number(score);
  if (!Number.isFinite(s)) return 0;
  return Math.max(0, Math.min(100, (s / 10) * 100));
}

/** Schema 用 ratingValue（5 星制，1 位小数，须与可见评分一致） */
export function ratingValueForSchema(product = {}) {
  return Math.round(productStars(product) * 10) / 10;
}

/** 百分制评分（0–10）→ 标签 */
export function ratingLabel(score) {
  const s = Number(score);
  if (!Number.isFinite(s)) return '—';
  if (s >= 9) return 'Exceptional';
  if (s >= 8) return 'Great';
  if (s >= 7) return 'Good';
  if (s >= 6) return 'Fair';
  return 'Poor';
}

/** 金额区间展示文案（统一来源，避免手写出错） */
export function priceNoteLabel(note) {
  switch (note) {
    case 'Budget':
      return 'Budget';
    case 'Mid-range':
      return 'Mid-range';
    case 'Premium':
      return 'Premium';
    default:
      return 'Price varies';
  }
}

/** HTML 转义（用于在 JS 拼接 JSON-LD 等场景的安全输出兜底） */
export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 当前年份（站点 footer / 披露用） */
export function siteYear() {
  return new Date().getFullYear();
}

export default md;
