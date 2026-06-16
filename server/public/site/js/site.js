/* ============================================================================
   site.js — 交互层（vanilla, defer）
   移动抽屉 / Mega menu ESC / 平滑滚动+聚焦 / scrollspy / FAQ / Sticky CTA 切换 /
   Back-to-top / 评分细分条入场 / Toast / 表单校验 / 分析事件委派。
   全部尊重 prefers-reduced-motion。
   ============================================================================ */
(function () {
  'use strict';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

  /* ---- 分析事件委派（无厂商时 console；后续接入 GA4 只需加载 tag） ---- */
  function pushEvent(payload) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(payload);
    if (!window.ga && !window.gtag) console.debug('[analytics]', payload);
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-event]');
    if (!el) return;
    const ds = el.dataset;
    pushEvent({
      event: ds.event,
      product_name: ds.product || undefined,
      brand: ds.brand || undefined,
      category: ds.category || undefined,
      article_slug: ds.article || undefined,
      cta_position: ds.ctaPosition || undefined,
      destination: ds.destination || undefined,
    });
  });

  /* ---- Toast ---- */
  const toast = $('[data-toast]');
  let toastTimer;
  function showToast(msg, variant) {
    if (!toast) return;
    const msgEl = $('[data-toast-msg]', toast);
    if (msgEl) msgEl.textContent = msg;
    toast.classList.toggle('c-toast--error', variant === 'error');
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 4500);
  }
  if (toast) {
    $('[data-toast-close]', toast)?.addEventListener('click', () => (toast.hidden = true));
    window.showToast = showToast;
  }

  /* ---- 移动抽屉（焦点陷阱 + ESC + scrim） ---- */
  const drawer = $('#mobile-drawer');
  const scrim = $('[data-drawer-scrim]');
  const toggle = $('.h-nav-toggle');
  let lastFocus = null;
  function openDrawer() {
    if (!drawer) return;
    lastFocus = document.activeElement;
    drawer.hidden = false;
    scrim && (scrim.hidden = false);
    requestAnimationFrame(() => drawer.classList.add('is-open'));
    toggle && toggle.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    const focusable = $$('a, button, summary, input', drawer).filter((e) => !e.disabled);
    focusable[0]?.focus({ preventScroll: true });
  }
  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove('is-open');
    toggle && toggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    const finish = () => {
      drawer.hidden = true;
      scrim && (scrim.hidden = true);
      lastFocus?.focus({ preventScroll: true });
    };
    if (reduceMotion) finish();
    else setTimeout(finish, 240);
  }
  if (toggle) toggle.addEventListener('click', openDrawer);
  if (scrim) scrim.addEventListener('click', closeDrawer);
  $$('[data-drawer-close]').forEach((b) => b.addEventListener('click', closeDrawer));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer && !drawer.hidden) closeDrawer();
    // 抽屉内焦点陷阱
    if (e.key === 'Tab' && drawer && !drawer.hidden && drawer.classList.contains('is-open')) {
      const f = $$('a, button, summary, input', drawer).filter((el) => !el.disabled && el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---- 平滑滚动 + 聚焦目标（hash 锚点） ---- */
  $$('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      history.replaceState(null, '', '#' + id);
    });
  });

  /* ---- Back to top ---- */
  const btt = $('[data-back-to-top]');
  if (btt) {
    const onScroll = () => { btt.hidden = window.scrollY <= 600; };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    btt.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      const h1 = $('h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    });
  }

  /* ---- FAQ accordion（aria-expanded / hidden；深链直达） ---- */
  $$('.faq-q').forEach((btn) => {
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      if (panel) panel.hidden = open;
    });
  });
  // 深链：打开对应 FAQ
  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) {
      const btn = target.querySelector?.('.faq-q') || (target.matches('.faq-q') ? target : null);
      const panel = target.matches('.faq-a') ? target : target.querySelector?.('.faq-a');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      if (panel) panel.hidden = false;
    }
  }

  /* ---- scrollspy：Sticky TOC + Hero Jump Nav 共用 ---- */
  const spyLinks = $$('.c-toc a[href^="#"], .c-hero-jump a[href^="#"], .hero-jump a[href^="#"]');
  if (spyLinks.length && 'IntersectionObserver' in window) {
    const targets = new Set();
    spyLinks.forEach((l) => { const t = document.getElementById(l.getAttribute('href').slice(1)); if (t) targets.add(t); });
    const byId = {};
    spyLinks.forEach((l) => {
      const id = l.getAttribute('href').slice(1);
      (byId[id] = byId[id] || []).push(l);
    });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const id = en.target.id;
        spyLinks.forEach((l) => l.removeAttribute('aria-current'));
        (byId[id] || []).forEach((l) => l.setAttribute('aria-current', 'true'));
      });
    }, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });
    targets.forEach((t) => io.observe(t));
  }

  /* ---- 评分细分条入场（viewport 触发 scaleX；reduced-motion 跳过） ---- */
  if (!reduceMotion && 'IntersectionObserver' in window) {
    const bars = $$('.c-rating-breakdown');
    const io = new IntersectionObserver((entries, obs) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.querySelectorAll('.rb-fill.is-animated').forEach((f) => f.classList.add('is-in'));
          obs.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    bars.forEach((b) => io.observe(b));
  } else {
    $$('.rb-fill.is-animated').forEach((f) => f.classList.add('is-in'));
  }

  /* ---- 详情页移动 Sticky CTA：滚动切换当前产品 ---- */
  const stickyCta = $('[data-sticky-cta]');
  if (stickyCta && 'IntersectionObserver' in window) {
    const nameEl = $('[data-sticky-name]', stickyCta);
    const linkEl = $('a[data-sticky-link]', stickyCta) || stickyCta.querySelector('a');
    const blocks = $$('[id^="product-"]').filter((e) => e.classList.contains('review-block'));
    const setActive = (p) => {
      if (!p) return;
      if (nameEl) nameEl.textContent = p.dataset.name || '';
      if (linkEl) {
        linkEl.setAttribute('href', p.dataset.url || '#');
        linkEl.dataset.product = p.dataset.productId || '';
        linkEl.dataset.brand = p.dataset.brand || '';
      }
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) setActive(en.target);
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    blocks.forEach((b) => io.observe(b));
  }

  /* ---- Social share：复制链接 / Web Share API ---- */
  $$('[data-share-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        showToast('Link copied to clipboard.');
      } catch {
        showToast('Copy failed — select the address bar instead.', 'error');
      }
    });
  });
  $$('[data-share]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const h1 = $('h1');
      if (navigator.share) {
        try { await navigator.share({ title: h1 ? h1.textContent : document.title, url: location.href }); }
        catch { /* user cancelled */ }
      } else {
        try { await navigator.clipboard.writeText(location.href); showToast('Link copied to clipboard.'); }
        catch { showToast('Sharing not supported here.', 'error'); }
      }
    });
  });

  /* ---- 表单（newsletter / contact）：前端校验 + aria-live 错误 ---- */
  $$('[data-newsletter-form], form.c-form').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = form.querySelector('input[type="email"]');
      const err = form.querySelector('[data-error]');
      const valid = (el) => el && el.value.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim());
      const required = $$('[required]', form);
      let firstInvalid = null;
      required.forEach((el) => {
        const ok = el.type === 'email' ? valid(el) : el.value.trim() !== '';
        el.setAttribute('aria-invalid', String(!ok));
        if (!ok && !firstInvalid) firstInvalid = el;
      });
      if (err) {
        if (firstInvalid) { err.textContent = 'Please enter a valid email address.'; err.hidden = false; }
        else { err.hidden = true; err.textContent = ''; }
      }
      if (firstInvalid) { firstInvalid.focus(); return; }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Sending…'; }
      pushEvent({ event: form.matches('[data-newsletter-form]') ? 'newsletter_signup' : 'contact_submit' });
      setTimeout(() => {
        if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || 'Submit'; }
        form.reset();
        showToast(form.matches('[data-newsletter-form]') ? 'Thanks! Check your inbox to confirm.' : 'Message sent. We will reply soon.');
      }, 600);
    });
  });
})();
