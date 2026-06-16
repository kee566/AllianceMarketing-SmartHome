import express from 'express';
import session from 'express-session';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdirSync } from 'node:fs';
import { apiRouter } from './routes/api.js';
import { siteRouter } from './routes/site.js';
import * as renderHelpers from './lib/render.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  },
}));

// 静态文件
app.use('/uploads', express.static(join(__dirname, '..', 'uploads')));
app.use('/admin-static', express.static(join(__dirname, 'public', 'admin')));
app.use('/static', express.static(join(__dirname, 'public', 'site'), {
  immutable: true,
  maxAge: '1y',
}));

// 视图引擎（EJS SSR）
app.set('view engine', 'ejs');
app.set('views', join(__dirname, 'views'));

// 视图层辅助函数注入到所有模板（md / starPercent / breakdownPercent ...）
Object.assign(app.locals, renderHelpers);

// 启动期扫描 uploads/ 真实文件 → 占位图 helper 据此决定 <img> vs SVG
try {
  const uploadsDir = join(__dirname, '..', 'uploads');
  app.locals.AVAILABLE_IMAGES = new Set(
    readdirSync(uploadsDir)
      .filter((f) => !f.startsWith('.'))
      .map((f) => '/uploads/' + f),
  );
} catch {
  app.locals.AVAILABLE_IMAGES = new Set();
}

// 路由
app.use('/api', apiRouter);

// 健康检查
app.get('/health', async (req, res) => {
  try {
    const { readJSON } = await import('./lib/store.js');
    const articles = await readJSON(join(__dirname, '..', 'data', 'articles.json'));
    const products = await readJSON(join(__dirname, '..', 'data', 'products.json'));
    const categories = await readJSON(join(__dirname, '..', 'data', 'categories.json'));
    res.json({
      ok: true,
      data: {
        articles: articles.filter(a => a.status === 'published').length,
        products: products.length,
        categories: categories.length,
        drafts: articles.filter(a => a.status === 'draft').length,
      },
    });
  } catch (err) {
    res.status(503).json({ ok: false, error: 'STORE_ERROR' });
  }
});

// 公开站点路由（EJS SSR，必须在 404 兜底之前）
app.use(siteRouter);

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` } });
});

// 全局错误处理
app.use((err, req, res, next) => {
  console.error(JSON.stringify({ level: 'error', ts: new Date().toISOString(), msg: err.message, stack: err.stack }));
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
});

app.listen(PORT, () => {
  console.log(`CMS server running on http://localhost:${PORT}`);
});

export default app;
