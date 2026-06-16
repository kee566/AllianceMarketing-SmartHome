import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CategorySchema,
  ProductSchema,
  ArticleSchema,
  AuthorSchema,
  validateCollection,
} from '../server/lib/validate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, '..', 'data');
const load = (f) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

describe('seed data validates against schemas', () => {
  it('categories.json', () => {
    const data = load('categories.json');
    validateCollection(CategorySchema, data);
    expect(data.length).toBeGreaterThanOrEqual(15); // 3 top + 12 sub
  });

  it('products.json (incl. V1.2 rating_breakdown / rank / best_for)', () => {
    const data = load('products.json');
    validateCollection(ProductSchema, data);
    expect(data.length).toBeGreaterThanOrEqual(10);
    // 旗舰款须有 7 维细分
    const withBreakdown = data.filter((p) => p.rating_breakdown);
    expect(withBreakdown.length).toBeGreaterThan(0);
    const b = withBreakdown[0].rating_breakdown;
    ['performance', 'setup', 'compatibility', 'value', 'privacy', 'long_term_cost', 'support'].forEach(
      (k) => expect(b).toHaveProperty(k),
    );
  });

  it('articles.json (incl. V1.2 at_a_glance / toc / methodology)', () => {
    const data = load('articles.json');
    validateCollection(ArticleSchema, data);
    expect(data.filter((a) => a.status === 'published').length).toBeGreaterThanOrEqual(3);
    const flagship = data.find((a) => a.slug === 'best-smart-locks-for-renters');
    expect(flagship.at_a_glance.length).toBeGreaterThan(0);
    expect(flagship.top_picks.length).toBeGreaterThanOrEqual(3);
  });

  it('authors.json', () => {
    const data = load('authors.json');
    validateCollection(AuthorSchema, data);
    expect(data.length).toBeGreaterThanOrEqual(3);
  });
});

describe('data integrity across collections', () => {
  it('every article.top_picks references an existing product id', () => {
    const products = load('products.json');
    const articles = load('articles.json');
    const ids = new Set(products.map((p) => p.id));
    for (const a of articles) {
      for (const id of a.top_picks || []) {
        expect(ids.has(id), `article ${a.slug} references missing product ${id}`).toBe(true);
      }
    }
  });

  it('every product.category_id and article.category_id references an existing category', () => {
    const cats = load('categories.json');
    const ids = new Set(cats.map((c) => c.id));
    for (const p of load('products.json')) {
      expect(ids.has(p.category_id), `product ${p.id} has bad category_id ${p.category_id}`).toBe(true);
    }
    for (const a of load('articles.json')) {
      expect(ids.has(a.category_id), `article ${a.slug} has bad category_id ${a.category_id}`).toBe(true);
    }
  });
});
