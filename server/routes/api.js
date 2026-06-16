import { Router } from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readJSON } from '../lib/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', '..', 'data');

export const apiRouter = Router();

// GET /api/categories — 全部分类
apiRouter.get('/categories', async (req, res, next) => {
  try {
    const categories = await readJSON(join(DATA_DIR, 'categories.json'));
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(categories);
  } catch (err) {
    next(err);
  }
});

// GET /api/categories/:slug — 单分类 + 子分类
apiRouter.get('/categories/:slug', async (req, res, next) => {
  try {
    const categories = await readJSON(join(DATA_DIR, 'categories.json'));
    const cat = categories.find(c => c.slug === req.params.slug);
    if (!cat) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Category not found' } });
    }
    const children = categories.filter(c => c.parent_id === cat.id);
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ ...cat, children });
  } catch (err) {
    next(err);
  }
});

// GET /api/articles — 已发布文章列表
apiRouter.get('/articles', async (req, res, next) => {
  try {
    const articles = await readJSON(join(DATA_DIR, 'articles.json'));
    const published = articles
      .filter(a => a.status === 'published')
      .map(({ body_md, ...rest }) => rest); // 摘要中不含正文
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.json(published);
  } catch (err) {
    next(err);
  }
});

// GET /api/articles/:slug — 单篇文章
apiRouter.get('/articles/:slug', async (req, res, next) => {
  try {
    const articles = await readJSON(join(DATA_DIR, 'articles.json'));
    const products = await readJSON(join(DATA_DIR, 'products.json'));
    const article = articles.find(a => a.slug === req.params.slug && a.status === 'published');
    if (!article) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Article not found' } });
    }

    // 展开 top_picks 为完整 product 对象
    const warnings = [];
    const topPicks = (article.top_picks || []).map(id => {
      const product = products.find(p => p.id === id);
      if (!product) {
        warnings.push(id);
        return null;
      }
      return product;
    });

    // 注入 disclosure
    const disclosure = article.has_affiliate_links
      ? 'As an Amazon Associate I earn from qualifying purchases. This page may contain affiliate links.'
      : null;

    const response = {
      ...article,
      top_picks: topPicks,
      disclosure,
    };

    const headers = { 'Cache-Control': 'public, max-age=300' };
    if (warnings.length > 0) {
      headers['X-Data-Warnings'] = `stale-product-ref:${warnings.join(',')}`;
      console.error(JSON.stringify({
        level: 'warn',
        ts: new Date().toISOString(),
        msg: 'stale product ref',
        article: article.id,
        products: warnings,
      }));
    }

    res.set(headers);
    res.json(response);
  } catch (err) {
    next(err);
  }
});

// GET /api/products — 产品列表
apiRouter.get('/products', async (req, res, next) => {
  try {
    let products = await readJSON(join(DATA_DIR, 'products.json'));
    if (req.query.category) {
      products = products.filter(p => p.category_id === req.query.category);
    }
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(products);
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id — 单产品
apiRouter.get('/products/:id', async (req, res, next) => {
  try {
    const products = await readJSON(join(DATA_DIR, 'products.json'));
    const product = products.find(p => p.id === req.params.id);
    if (!product) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found' } });
    }
    res.set('Cache-Control', 'public, max-age=3600');
    res.json(product);
  } catch (err) {
    next(err);
  }
});
