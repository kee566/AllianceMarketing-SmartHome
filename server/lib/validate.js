import { z } from 'zod';

export const CategorySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name_en: z.string().min(1).max(80),
  name_zh: z.string().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  parent_id: z.string().nullable().default(null),
  description: z.string().min(1).max(500),
  icon: z.string().min(1).max(40),
});

export const ProductSchema = z.object({
  id: z.string().regex(/^prod_[a-z0-9-]+$/),
  brand: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  category_id: z.string(),
  image: z.string().startsWith('/uploads/'),
  affiliate_url: z.string().url(),
  asin: z.string().regex(/^B[0-9A-Z]{9}$/),
  affiliate_disclosure_required: z.boolean(),
  last_checked: z.string(),
  rating_editorial: z.number().min(0).max(10),
  award: z.string().optional(),
  pros: z.array(z.string()).default([]),
  cons: z.array(z.string()).default([]),
  price_note: z.enum(['Budget', 'Mid-range', 'Premium', 'Price varies']).default('Price varies'),
  specs: z.record(z.string()).default({}),
  // V1.2 增补（全部 optional/default，向后兼容）
  rank: z.number().int().positive().max(50).optional(),
  rating_stars: z.number().min(0).max(5).optional(),
  rating_breakdown: z.object({
    performance: z.number().min(0).max(10),
    setup: z.number().min(0).max(10),
    compatibility: z.number().min(0).max(10),
    value: z.number().min(0).max(10),
    privacy: z.number().min(0).max(10),
    long_term_cost: z.number().min(0).max(10),
    support: z.number().min(0).max(10),
  }).optional(),
  best_for: z.string().max(160).optional(),
  review_anchor: z.string().regex(/^product-[0-9]+$/).optional(),
  sub_badges: z.array(z.string()).default([]),
});

export const ArticleSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(200),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  category_id: z.string(),
  status: z.enum(['draft', 'published']).default('draft'),
  published_at: z.string().datetime().nullable().default(null),
  updated_at: z.string().datetime(),
  author: z.string().min(1).max(100),
  reviewer: z.string().min(1).max(100).optional().default(''),
  has_affiliate_links: z.boolean().default(false),
  seo: z.object({
    meta_title: z.string().max(70).optional().default(''),
    meta_description: z.string().max(160).optional().default(''),
    canonical: z.string().optional().default(''),
    og_image: z.string().optional().default(''),
  }).default({}),
  intro: z.string().min(1).max(500),
  top_picks: z.array(z.string()).default([]),
  body_md: z.string().default(''),
  buying_guide_sections: z.array(z.string()).default([]),
  faqs: z.array(z.object({
    question: z.string().min(1).max(200),
    answer: z.string().min(1).max(2000),
  })).default([]),
  verdict: z.string().max(500).optional().default(''),
  // V1.2 增补（全部 optional/default，向后兼容）
  author_id: z.string().optional(),
  reviewer_id: z.string().optional(),
  at_a_glance: z.array(z.object({
    label: z.string().min(1).max(60),
    icon: z.string().min(1).max(40),
    anchor: z.string().min(1).max(40),
    sub: z.string().max(80).optional().default(''),
  })).default([]),
  toc: z.array(z.string()).default([]),
  hero_jump: z.array(z.string()).default([]),
  methodology: z.string().max(2000).optional().default(''),
  key_features: z.array(z.object({
    heading: z.string().min(1).max(120),
    body: z.string().min(1).max(800),
  })).default([]),
  tips: z.array(z.string()).default([]),
});

export const AuthorSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(100),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  job_title: z.string().min(1).max(100),
  avatar: z.string().default(''),
  bio: z.string().min(1).max(1000),
  credentials: z.array(z.string()).default([]),
  testing_hours: z.number().int().nonnegative().optional(),
  disclosure_url: z.string().default('/disclosure/'),
});

// 写入前校验整份数据的函数
export function validateCollection(schema, data) {
  if (!Array.isArray(data)) {
    throw new ValidationError('Data must be an array');
  }
  const errors = [];
  for (const [i, item] of data.entries()) {
    const result = schema.safeParse(item);
    if (!result.success) {
      errors.push({ index: i, errors: result.error.issues });
    }
  }
  if (errors.length > 0) {
    throw new ValidationError(`Validation failed for ${errors.length} item(s)`, errors);
  }
  return data;
}

export class ValidationError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}
