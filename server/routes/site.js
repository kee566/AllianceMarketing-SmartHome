import { Router } from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readJSON } from '../lib/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', '..', 'data');

export const siteRouter = Router();

// ----------------------------------------------------------------------------
// 站点常量
// ----------------------------------------------------------------------------
const SITE = {
  name: 'BrightHome',
  tagline: 'Smart home made simple',
  url: (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  description:
    'Independent smart home buying guides, hands-on comparisons, and Amazon-friendly picks for security, cleaning, and energy savings.',
};

const TOP_CATEGORY_SLUGS = new Set([
  'smart-home-security',
  'smart-cleaning-robots',
  'smart-energy-automation',
]);

// 详情页 canonical 章节锚点（与 detail.ejs / sticky-toc 联动）
const DETAIL_SECTIONS = [
  { label: 'Top Picks', id: 'top-picks' },
  { label: 'At-a-Glance', id: 'at-a-glance' },
  { label: 'Comparison', id: 'comparison' },
  { label: 'Rating Breakdown', id: 'rating-breakdown' },
  { label: 'Reviews', id: 'reviews' },
  { label: 'Buying Guide', id: 'buying-guide' },
  { label: 'Key Features', id: 'key-features' },
  { label: 'Tips', id: 'tips' },
  { label: 'FAQ', id: 'faq' },
  { label: 'Methodology', id: 'methodology' },
  { label: 'Verdict', id: 'verdict' },
];

// ----------------------------------------------------------------------------
// 数据加载（每请求一次批量读 4 个 JSON；小文件，OS 缓存）
// ----------------------------------------------------------------------------
async function loadData() {
  const [categories, products, articles, authors] = await Promise.all([
    readJSON(join(DATA_DIR, 'categories.json')),
    readJSON(join(DATA_DIR, 'products.json')),
    readJSON(join(DATA_DIR, 'articles.json')),
    readJSON(join(DATA_DIR, 'authors.json')),
  ]);
  return { categories, products, articles, authors };
}

// ----------------------------------------------------------------------------
// 分类辅助
// ----------------------------------------------------------------------------
const byId = (list, id) => list.find((c) => c.id === id);
const bySlug = (list, slug) => list.find((c) => c.slug === slug);
const topCategories = (list) => list.filter((c) => !c.parent_id);
const childrenOf = (list, parentId) => list.filter((c) => c.parent_id === parentId);

function subtreeIds(categories, rootId) {
  const ids = new Set([rootId]);
  for (const c of categories) {
    if (c.parent_id && ids.has(c.parent_id)) ids.add(c.id);
  }
  return ids;
}

function ancestorsOf(categories, leafId) {
  const chain = [];
  let cur = byId(categories, leafId);
  while (cur) {
    chain.unshift(cur);
    cur = cur.parent_id ? byId(categories, cur.parent_id) : null;
  }
  return chain;
}

function productsInSubtree(products, categories, rootId) {
  const ids = subtreeIds(categories, rootId);
  return products.filter((p) => ids.has(p.category_id));
}

function articlesInSubtree(articles, categories, rootId) {
  const ids = subtreeIds(categories, rootId);
  return publishedArticles(articles).filter((a) => ids.has(a.category_id));
}

// ----------------------------------------------------------------------------
// 文章 / 产品辅助
// ----------------------------------------------------------------------------
const publishedArticles = (articles) =>
  articles
    .filter((a) => a.status === 'published')
    .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

const articleBySlug = (articles, slug) =>
  publishedArticles(articles).find((a) => a.slug === slug);

/** 展开文章 top_picks 为完整产品对象（照搬 api.js 语义） */
function expandPicks(article, products) {
  const warnings = [];
  const picks = (article.top_picks || [])
    .map((id) => {
      const p = products.find((x) => x.id === id);
      if (!p) {
        warnings.push(id);
        return null;
      }
      return p;
    })
    .filter(Boolean);
  if (warnings.length) {
    console.error(
      JSON.stringify({
        level: 'warn',
        ts: new Date().toISOString(),
        msg: 'stale product ref',
        article: article.id,
        products: warnings,
      }),
    );
  }
  // 按 rank 排序（无 rank 保持原序）
  return picks.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
}

function resolveAuthor(idOrName, authors) {
  if (!idOrName) return null;
  const byIdMatch = authors.find((a) => a.id === idOrName || a.slug === idOrName);
  if (byIdMatch) return byIdMatch;
  return { name: idOrName, job_title: '', bio: '', credentials: [], fallback: true };
}

function relatedArticles(articles, article, limit = 3) {
  return publishedArticles(articles)
    .filter((a) => a.id !== article.id && a.category_id === article.category_id)
    .slice(0, limit);
}

/** 按评分排序的产品（用于 Best Picks 网格） */
const byRatingDesc = (a, b) => (b.rating_editorial ?? 0) - (a.rating_editorial ?? 0);

// ----------------------------------------------------------------------------
// At-a-Glance 派生（数据缺失时由 picks 的 award / best_for 生成）
// ----------------------------------------------------------------------------
function deriveAtAGlance(article, picks) {
  if (Array.isArray(article.at_a_glance) && article.at_a_glance.length) {
    return article.at_a_glance;
  }
  const awardIcon = (award) => {
    if (/budget|value/i.test(award)) return 'wallet';
    if (/premium/i.test(award)) return 'star';
    if (/smart|home/i.test(award)) return 'home';
    if (/battery/i.test(award)) return 'battery';
    if (/subscription/i.test(award)) return 'shield';
    return 'check';
  };
  return picks.slice(0, 4).map((p) => ({
    label: p.award || 'Top Pick',
    icon: awardIcon(p.award),
    anchor: p.review_anchor || `product-${p.rank || 1}`,
    sub: p.best_for || '',
  }));
}

// ----------------------------------------------------------------------------
// TOC 派生（仅保留有内容的章节）
// ----------------------------------------------------------------------------
function deriveToc(article, picks) {
  const has = {
    'top-picks': picks.length > 0,
    'at-a-glance': true,
    comparison: picks.length > 0,
    'rating-breakdown': picks.some((p) => p.rating_breakdown),
    reviews: picks.length > 0,
    'buying-guide': article.buying_guide_sections?.length > 0,
    'key-features': article.key_features?.length > 0,
    tips: article.tips?.length > 0,
    faq: article.faqs?.length > 0,
    methodology: Boolean(article.methodology),
    verdict: Boolean(article.verdict),
  };
  return DETAIL_SECTIONS.filter((s) => has[s.id]).map((s) => ({
    label: s.label,
    href: s.id === 'reviews' && picks.length ? '#' + (picks[0].review_anchor || 'product-1') : `#${s.id}`,
  }));
}

// ----------------------------------------------------------------------------
// 导航构建
// ----------------------------------------------------------------------------
function buildNav(categories, articles) {
  return topCategories(categories).map((cat) => {
    const kids = childrenOf(categories, cat.id);
    const guides = articlesInSubtree(articles, categories, cat.id).slice(0, 3);
    return { category: cat, children: kids, guides };
  });
}

// ----------------------------------------------------------------------------
// JSON-LD 构建器
// ----------------------------------------------------------------------------
const abs = (path) => SITE.url + (path.startsWith('/') ? path : '/' + path);

function breadcrumbLd(chain) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: chain.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name_en,
      item: abs('/' + c.slug + '/'),
    })),
  };
}

function personLd(author) {
  if (!author) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: author.name,
    jobTitle: author.job_title || undefined,
    url: author.slug ? abs('/authors/' + author.slug + '/') : undefined,
    description: author.bio || undefined,
    knowsAbout: (author.credentials || []).slice(0, 5),
  };
}

function productReviewLd(product, siteUrl) {
  const stars = product.rating_stars ?? (product.rating_editorial ? product.rating_editorial / 2 : null);
  const review = {
    '@type': 'Review',
    reviewRating: stars
      ? { '@type': 'Rating', ratingValue: Math.round(stars * 10) / 10, bestRating: 5 }
      : undefined,
    author: { '@type': 'Organization', name: SITE.name },
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${product.brand} ${product.name}`,
    image: product.image ? [abs(product.image)] : undefined,
    brand: { '@type': 'Brand', name: product.brand },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: abs('/'),
      priceSpecification: product.price_note
        ? { '@type': 'PriceSpecification', name: product.price_note }
        : undefined,
    },
    review: review,
  };
}

function faqLd(faqs) {
  if (!faqs?.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}

function articleLd(article, picks, author, reviewer, chain) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.seo?.meta_description || article.intro,
    datePublished: article.published_at,
    dateModified: article.updated_at,
    mainEntityOfPage: abs('/' + article.slug + '/'),
    image: article.seo?.og_image ? [abs(article.seo.og_image)] : undefined,
    author: personLd(author) || { '@type': 'Organization', name: SITE.name },
    publisher: { '@type': 'Organization', name: SITE.name },
    articleSection: chain.map((c) => c.name_en).join(' / '),
  };
  if (reviewer) ld.contributor = personLd(reviewer);
  return ld;
}

function itemListLd(items, itemUrlFn) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: itemUrlFn(it, i),
      name: it._ldName || it.title || `${it.brand} ${it.name}`,
    })),
  };
}

function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: SITE.url,
    description: SITE.description,
    potentialAction: {
      '@type': 'SearchAction',
      target: abs('/?q={search_term_string}'),
      'query-input': 'required name=search_term_string',
    },
  };
}

// ----------------------------------------------------------------------------
// 公共 page 装配
// ----------------------------------------------------------------------------
function basePage(opts) {
  return {
    site: SITE,
    seo: {
      title: `${SITE.name} — ${SITE.tagline}`,
      metaDescription: SITE.description,
      canonical: '/',
      ogType: 'website',
      ...opts.seo,
    },
    jsonLd: opts.jsonLd || [],
    ...opts,
  };
}

// ----------------------------------------------------------------------------
// 中间件：尾斜杠规范化（/x → 301 /x/）
// ----------------------------------------------------------------------------
siteRouter.use((req, res, next) => {
  const p = req.path;
  if (p === '/' || p.endsWith('/')) return next();
  if (/\.[a-z0-9]+$/i.test(p)) return next(); // 带扩展名的资源不重定向
  // 在路径末尾补斜杠，保留 query/hash
  const qIdx = req.originalUrl.search(/[?#]/);
  const base = qIdx === -1 ? req.originalUrl : req.originalUrl.slice(0, qIdx);
  const rest = qIdx === -1 ? '' : req.originalUrl.slice(qIdx);
  return res.redirect(301, base + '/' + rest);
});

// ----------------------------------------------------------------------------
// 中间件：每请求数据加载 + 公共 locals
// ----------------------------------------------------------------------------
siteRouter.use(async (req, res, next) => {
  try {
    const data = await loadData();
    req.siteData = data;
    res.locals.site = SITE;
    res.locals.nav = buildNav(data.categories, data.articles);
    res.locals.year = new Date().getFullYear();
    // 产品 → 所属文章 slug（用于产品卡 "Read review" 链接回退）
    const productArticle = {};
    publishedArticles(data.articles).forEach((a) =>
      (a.top_picks || []).forEach((pid) => { if (!(pid in productArticle)) productArticle[pid] = a.slug; }),
    );
    res.locals.productArticle = productArticle;
    next();
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// 首页
// ----------------------------------------------------------------------------
siteRouter.get('/', async (req, res, next) => {
  try {
    const { categories, products, articles } = req.siteData;
    const tops = topCategories(categories).map((cat) => ({
      category: cat,
      children: childrenOf(categories, cat.id),
      picks: productsInSubtree(products, categories, cat.id).sort(byRatingDesc).slice(0, 4),
    }));

    // 首页 Top Picks：跨分类各取评分最高 1 款，凑 4 张
    const featuredPicks = tops
      .flatMap((t) => t.picks.slice(0, 1))
      .sort(byRatingDesc)
      .slice(0, 4);

    // 快速对比：评分前 5 款
    const comparison = [...products].sort(byRatingDesc).slice(0, 5);

    // Featured Reviews：6 篇已发布文章
    const featured = publishedArticles(articles).slice(0, 6);

    const page = basePage({
      seo: {
        title: `${SITE.name} — ${SITE.tagline}`,
        metaDescription: SITE.description,
        canonical: '/',
        ogType: 'website',
      },
      jsonLd: [
        websiteLd(),
        itemListLd(featured, (a) => abs('/' + a.slug + '/')),
      ],
      tops,
      featuredPicks,
      comparison,
      featured,
      heroJump: [
        { label: 'Top Picks', href: '#top-picks' },
        { label: 'Quick Comparison', href: '#comparison' },
        { label: 'Buying Guides', href: '#guides' },
        { label: 'How We Tested', href: '#how-we-tested' },
      ],
      starterKits: STARTER_KITS,
      howWeTested: HOW_WE_TESTED,
      trust: TRUST_STATS,
    });
    res.render('pages/home', { page });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// 静态页
// ----------------------------------------------------------------------------
siteRouter.get('/about/', (req, res) =>
  res.render('pages/about', {
    page: basePage({
      seo: seoFor('About BrightHome', 'Who we are and how we test smart home gear.', '/about/'),
      jsonLd: [],
    }),
  }),
);
siteRouter.get('/disclosure/', (req, res) =>
  res.render('pages/disclosure', {
    page: basePage({
      seo: seoFor('Affiliate Disclosure', 'How BrightHome makes money via the Amazon Associates program.', '/disclosure/'),
      jsonLd: [],
    }),
  }),
);
siteRouter.get('/privacy/', (req, res) =>
  res.render('pages/privacy', {
    page: basePage({
      seo: seoFor('Privacy Policy', 'How BrightHome handles your data and privacy.', '/privacy/'),
      jsonLd: [],
    }),
  }),
);
siteRouter.get('/contact/', (req, res) =>
  res.render('pages/contact', {
    page: basePage({
      seo: seoFor('Contact Us', 'Get in touch with the BrightHome team.', '/contact/'),
      jsonLd: [],
    }),
  }),
);

// ----------------------------------------------------------------------------
// 作者页
// ----------------------------------------------------------------------------
siteRouter.get('/authors/:slug/', async (req, res, next) => {
  try {
    const { authors, articles } = req.siteData;
    const author = authors.find((a) => a.slug === req.params.slug);
    if (!author) return next(); // → 404
    const authored = publishedArticles(articles).filter(
      (a) => a.author_id === author.id || a.author === author.name,
    );
    const page = basePage({
      seo: seoFor(`${author.name} — ${author.job_title || 'Contributor'}`, author.bio || author.name, '/authors/' + author.slug + '/'),
      jsonLd: [personLd(author)],
      author,
      authored,
    });
    res.render('pages/author', { page });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// SEO 文本路由
// ----------------------------------------------------------------------------
siteRouter.get('/sitemap.xml', async (req, res, next) => {
  try {
    const { categories, articles } = req.siteData;
    const urls = ['/']
      .concat(topCategories(categories).map((c) => '/' + c.slug + '/'))
      .concat(
        categories.filter((c) => c.parent_id).map((c) => {
          const parent = byId(categories, c.parent_id);
          return `/${parent.slug}/${c.slug}/`;
        }),
      )
      .concat(publishedArticles(articles).map((a) => '/' + a.slug + '/'))
      .concat(['/about/', '/disclosure/', '/privacy/', '/contact/']);
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls
        .map((u) => `  <url><loc>${abs(u)}</loc><changefreq>weekly</changefreq></url>`)
        .join('\n') +
      `\n</urlset>\n`;
    res.type('application/xml').send(xml);
  } catch (err) {
    next(err);
  }
});

siteRouter.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);
});

// ----------------------------------------------------------------------------
// 单段分发：顶级分类 OR 文章详情
// ----------------------------------------------------------------------------
siteRouter.get('/:slug/', async (req, res, next) => {
  try {
    const { categories, products, articles, authors } = req.siteData;
    const slug = req.params.slug;

    // 顶级分类页
    if (TOP_CATEGORY_SLUGS.has(slug)) {
      const cat = bySlug(categories, slug);
      return res.render('pages/category', {
        page: buildCategoryPage(cat, categories, products, articles),
      });
    }

    // 文章详情页
    const article = articleBySlug(articles, slug);
    if (article) {
      return res.render('pages/detail', {
        page: buildDetailPage(article, categories, products, articles, authors),
      });
    }

    next(); // → 404
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// 两段分发：二级分类页
// ----------------------------------------------------------------------------
siteRouter.get('/:topSlug/:subSlug/', async (req, res, next) => {
  try {
    const { categories, products, articles } = req.siteData;
    const top = bySlug(categories, req.params.topSlug);
    const sub = bySlug(categories, req.params.subSlug);
    if (!top || !sub || sub.parent_id !== top.id) return next(); // → 404
    const page = buildSubcategoryPage(sub, top, categories, products, articles);
    res.render('pages/subcategory', { page });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------------------------
// 站内 404
// ----------------------------------------------------------------------------
siteRouter.use((req, res) => {
  res.status(404).render('pages/404', {
    page: basePage({
      seo: seoFor('Page Not Found', 'The page you are looking for could not be found.', '/404/'),
      jsonLd: [],
    }),
  });
});

// ----------------------------------------------------------------------------
// 页面装配器
// ----------------------------------------------------------------------------
function seoFor(title, metaDescription, canonical) {
  return { title: `${title} | ${SITE.name}`, metaDescription, canonical, ogType: 'article' };
}

function buildCategoryPage(cat, categories, products, articles) {
  const chain = ancestorsOf(categories, cat.id);
  const kids = childrenOf(categories, cat.id);
  const subProducts = productsInSubtree(products, categories, cat.id).sort(byRatingDesc);
  const subArticles = articlesInSubtree(articles, categories, cat.id);
  const vsArticles = subArticles.filter((a) => /vs/i.test(a.title)).slice(0, 3);
  const howTo = subArticles.filter((a) => /how|guide|install|set ?up/i.test(a.title)).slice(0, 3);
  const guides = subArticles.filter((a) => !vsArticles.includes(a) && !howTo.includes(a)).slice(0, 6);
  return basePage({
    category: cat,
    chain,
    children: kids,
    picks: subProducts.slice(0, 8),
    comparison: subProducts.slice(0, 5),
    guides,
    vsArticles,
    howTo,
    howWeTested: HOW_WE_TESTED,
    faqs: CATEGORY_FAQS[cat.id] || [],
    seo: seoFor(cat.name_en, cat.description, '/' + cat.slug + '/'),
    jsonLd: [
      breadcrumbLd(chain),
      itemListLd(
        subProducts.slice(0, 8).map((p) => ({ ...p, _ldName: `${p.brand} ${p.name}` })),
        (p) => abs('/' + cat.slug + '/#product-' + (p.rank || '')),
      ),
    ],
  });
}

function buildSubcategoryPage(sub, top, categories, products, articles) {
  const chain = [top, sub];
  const subProducts = products.filter((p) => p.category_id === sub.id).sort(byRatingDesc);
  const subArticles = publishedArticles(articles).filter((a) => a.category_id === sub.id);
  return basePage({
    category: sub,
    top,
    chain,
    picks: subProducts.slice(0, 8),
    comparison: subProducts.slice(0, 5),
    guides: subArticles.slice(0, 6),
    faqs: [],
    seo: seoFor(`Best ${sub.name_en} of 2026`, sub.description, `/${top.slug}/${sub.slug}/`),
    jsonLd: [
      breadcrumbLd(chain),
      itemListLd(
        subProducts.slice(0, 8).map((p) => ({ ...p, _ldName: `${p.brand} ${p.name}` })),
        () => abs(`/${top.slug}/${sub.slug}/`),
      ),
    ],
  });
}

function buildDetailPage(article, categories, products, articles, authors) {
  const picks = expandPicks(article, products);
  const flagship = picks[0] || null;
  const author = resolveAuthor(article.author_id || article.author, authors);
  const reviewer = resolveAuthor(article.reviewer_id || article.reviewer, authors);
  const chain = ancestorsOf(categories, article.category_id);
  const related = relatedArticles(articles, article, 3);
  const toc = deriveToc(article, picks);
  const atAGlance = deriveAtAGlance(article, picks);
  const disclosure = article.has_affiliate_links
    ? 'As an Amazon Associate I earn from qualifying purchases. This page may contain affiliate links. If you buy through our links, we may earn a commission at no extra cost to you.'
    : null;

  const jsonLd = [
    breadcrumbLd([...chain, { id: article.id, slug: article.slug, name_en: article.title }]),
    articleLd(article, picks, author, reviewer, chain),
    itemListLd(
      picks.map((p) => ({ ...p, _ldName: `${p.brand} ${p.name}` })),
      (p) => abs('/' + article.slug + '/#' + (p.review_anchor || 'product-' + (p.rank || 1))),
    ),
    faqLd(article.faqs),
    personLd(author),
    ...picks.filter((p) => p.rating_editorial != null).map((p) => productReviewLd(p, SITE.url)),
  ].filter(Boolean);

  return basePage({
    article,
    picks,
    flagship,
    author,
    reviewer,
    chain,
    related,
    toc,
    atAGlance,
    disclosure,
    seo: {
      title: article.seo?.meta_title || `${article.title} | ${SITE.name}`,
      metaDescription: article.seo?.meta_description || article.intro,
      canonical: article.seo?.canonical || '/' + article.slug + '/',
      ogType: 'article',
    },
    jsonLd,
  });
}

// ----------------------------------------------------------------------------
// 静态内容（首页 / 分类页用）
// ----------------------------------------------------------------------------
const TRUST_STATS = [
  { value: '100+', label: 'Products compared' },
  { value: '50+', label: 'Hands-on hours' },
  { value: '2026', label: 'Updated June 2026' },
  { value: '100%', label: 'Independently researched' },
];

const HOW_WE_TESTED = [
  { step: 'Research real use cases', zh: '研究真实家庭使用场景', desc: 'We start from how families actually use each device, not spec sheets.' },
  { step: 'Compare specs that matter', zh: '对比真正影响体验的参数', desc: 'We focus on the specs that change your daily experience.' },
  { step: 'Check ecosystem compatibility', zh: '检查生态兼容', desc: 'Alexa, Google Home, Apple Home, Matter, and Thread support verified.' },
  { step: 'Explain trade-offs clearly', zh: '明确说明优缺点', desc: 'Clear pros, cons, and long-term costs for every pick.' },
];

const STARTER_KITS = [
  { id: 'apartment', title: 'Apartment Starter Kit', zh: '租房智能家居套装', desc: 'Renter-friendly, no-drill essentials for small spaces.', price: 'Budget–Mid-range' },
  { id: 'pet', title: 'Pet Owner Starter Kit', zh: '宠物家庭智能家居套装', desc: 'Robot vacuums, cameras, and sensors for homes with pets.', price: 'Mid-range' },
  { id: 'senior', title: 'Senior Safety Kit', zh: '老人安全智能家居套装', desc: 'Doorbell, leak and smoke sensors, and emergency alerts.', price: 'Budget' },
  { id: 'energy', title: 'Energy Saving Kit', zh: '节能智能家居套装', desc: 'Thermostats, plugs, and monitoring to cut bills.', price: 'Mid-range' },
];

const CATEGORY_FAQS = {
  'smart-home-security': [
    { question: 'Do I need a subscription for smart security cameras?', answer: 'No. Many cameras offer local storage or free cloud clips. We highlight subscription-free options in our guides.' },
    { question: 'Can renters install smart locks?', answer: 'Yes. Retrofit smart locks fit over your existing deadbolt and need no permanent modifications.' },
    { question: 'Which ecosystem works best for security?', answer: 'Most modern security gear supports Alexa and Google Home; look for Matter for future-proof cross-platform support.' },
  ],
  'smart-cleaning-robots': [
    { question: 'Are robot vacuums good for pet hair?', answer: 'Yes, models with strong suction, rubber brushes, and self-empty bases handle pet hair best.' },
    { question: 'Do I need a mop combo?', answer: 'Only if you have hard floors. Combo bots save space but cost more and need more maintenance.' },
  ],
  'smart-energy-automation': [
    { question: 'What is Matter and do I need it?', answer: 'Matter is a unified smart home standard that lets devices work across Alexa, Google, and Apple. Choosing Matter-compatible gear future-proofs your setup.' },
    { question: 'Do smart plugs really save energy?', answer: 'They help cut phantom load and automate schedules; energy-monitoring plugs show where your watts go.' },
  ],
};

export { SITE, HOW_WE_TESTED };
