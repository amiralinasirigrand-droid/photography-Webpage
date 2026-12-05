import { ui } from './i18n.js';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const L = document.documentElement.lang === 'fa' ? 'fa' : 'en';
const RTL = L === 'fa';
const T = ui[L];
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const session = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };
const num = (n) => (RTL ? Number(n).toLocaleString('fa-IR') : String(n));
const pad2 = (n) => (RTL ? Number(n).toLocaleString('fa-IR', { minimumIntegerDigits: 2 }) : String(n).padStart(2, '0'));

/* ------------------------------------------------------------------ */
/*  1. Content                                                         */
/* ------------------------------------------------------------------ */
const getJSON = (url) => fetch(url, { cache: 'no-cache' }).then((r) => r.json());
const [site, { categories = [] }] = await Promise.all([getJSON('content/site.json'), getJSON('content/galleries.json')]);
const loc = (o, f) => (o && (o[`${f}_${L}`] || o[`${f}_en`])) || '';
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

const name = loc(site, 'name');
const [first, ...rest] = name.split(' ');
const values = {
  name, first, last: rest.join(' '),
  initials: RTL ? name : `${first[0] || ''}.${(rest[0] || ' ')[0]}.`,
  role: loc(site, 'role'), location: loc(site, 'location'),
};
const resolve = (key) => {
  if (key.startsWith('ui.')) return key.slice(3).split('.').reduce((o, k) => (o ? o[k] : ''), T) || '';
  return values[key] || '';
};
document.title = `${name} — ${values.role}`;
$$('[data-t]').forEach((el) => { el.textContent = resolve(el.dataset.t); });
$$('[data-title]').forEach((el) => { const [a, b] = T[el.dataset.title]; el.innerHTML = `${esc(a)}<br><em>${esc(b)}</em>`; });
$$('[data-year]').forEach((el) => { el.textContent = num(new Date().getFullYear()).replace(/٬/g, ''); });

const packages = list(site.packages);
const testimonials = list(site.testimonials);
const faq = list(site.faq);
const featured = list(site.featured);
const has = { packages: packages.length, testimonials: testimonials.length, faq: faq.length };
$$('[data-if]').forEach((el) => { if (!has[el.dataset.if]) el.remove(); });

$('[data-intro]').innerHTML = loc(site, 'intro').split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(' ');
$('[data-about]').innerHTML = loc(site, 'about').split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('');
$('[data-services]').innerHTML = categories.map((c) => `<li><a href="#${esc(c.slug)}" data-hover>${esc(loc(c, 'title'))}</a></li>`).join('');
$('[data-about-img]').src = site.about_image || '';
$('[data-about-img]').alt = name;
$('[data-marquee]').innerHTML = `<span>${esc(T.marquee)}</span>`.repeat(4);

// contact
const mail = $('[data-mail]');
if (site.email) { mail.textContent = site.email; mail.href = `mailto:${site.email}`; } else mail.remove();
const phone = $('[data-phone]');
if (site.phone) phone.innerHTML = `<a href="tel:${esc(site.phone.replace(/\s/g, ''))}" dir="ltr" data-hover>${esc(site.phone)}</a>`; else phone.remove();
const waNumber = String(site.whatsapp || '').replace(/\D/g, '');
const waLink = waNumber ? `https://wa.me/${waNumber}` : '';
const socials = [['Instagram', site.instagram], ['Telegram', site.telegram], ['WhatsApp', waLink]].filter(([, u]) => u);
$('[data-social]').innerHTML = socials.map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener" data-hover>${n} ↗</a></li>`).join('');
if (waLink) { const wa = $('[data-whatsapp]'); wa.href = waLink; wa.hidden = false; wa.title = T.whatsapp; }

// categories (horizontal portfolio)
$('[data-categories]').innerHTML = categories.map((c, i) => `
  <a class="series__card" href="#${esc(c.slug)}" data-view>
    <div class="media" data-gl><img src="${esc(c.cover || list(c.photos)[0] || '')}" alt="${esc(loc(c, 'title'))}"></div>
    <h3>${esc(loc(c, 'title'))}</h3>
    <p>${pad2(i + 1)} / ${esc(T.photos(list(c.photos).length))}</p>
  </a>`).join('');
$('[data-occasions]').innerHTML = [...categories.map((c) => loc(c, 'title')), T.form.other].map((o) => `<option>${esc(o)}</option>`).join('');

// selected work
$('[data-works]').innerHTML = featured.map((w, i) => `
  <figure class="work__item" data-view data-feature="${i}">
    <span class="work__idx">${pad2(i + 1)}</span>
    <div class="media" data-gl><img src="${esc(w.image)}" alt="${esc(loc(w, 'title'))}"></div>
    <figcaption><b>${esc(loc(w, 'title'))}</b><span>${esc(loc(w, 'place'))}</span></figcaption>
  </figure>`).join('');

// packages, testimonials, faq
if (has.packages) {
  $('[data-packages]').innerHTML = packages.map((p) => `
    <article class="pack${p.highlight ? ' pack--hi' : ''}">
      <h3>${esc(loc(p, 'name'))}</h3>
      <p class="pack__price">${esc(loc(p, 'price'))}</p>
      <ul>${loc(p, 'features').split('\n').filter((s) => s.trim()).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <a href="#contact" class="pack__cta" data-hover>${esc(T.book)}</a>
    </article>`).join('');
}
if (has.testimonials) {
  $('[data-testimonials]').innerHTML = testimonials.map((q) => `
    <blockquote><p>“${esc(loc(q, 'text'))}”</p><cite>— ${esc(q.name || '')}</cite></blockquote>`).join('');
}
if (has.faq) {
  $('[data-faq]').innerHTML = faq.map((f) => `<details><summary data-hover>${esc(loc(f, 'q'))}</summary><p>${esc(loc(f, 'a'))}</p></details>`).join('');
}

// structured data for search engines
const ld = document.createElement('script');
ld.type = 'application/ld+json';
ld.textContent = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'ProfessionalService', name: `${site.name_en} Photography`,
  alternateName: site.name_fa, description: site.intro_en, image: site.about_image, email: site.email || undefined,
  telephone: site.phone || undefined, sameAs: [site.instagram, site.telegram].filter(Boolean),
});
document.head.appendChild(ld);

// language switch
$$('[data-lang-switch]').forEach((b) => b.addEventListener('click', () => {
  store.set('lang', RTL ? 'en' : 'fa');
  session.set('fast', '1');
  location.reload();
}));

// clock
const clock = $('[data-clock]');
const tick = () => { clock.textContent = new Date().toLocaleTimeString(RTL ? 'fa-IR' : [], { hour: '2-digit', minute: '2-digit' }); };
tick(); setInterval(tick, 30000);

// light image protection (deters casual right-click saving)
document.addEventListener('contextmenu', (e) => { if (e.target.closest('img, .gl, [data-gl]')) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (e.target.tagName === 'IMG') e.preventDefault(); });

/* ------------------------------------------------------------------ */
/*  2. Smooth scroll                                                   */
/* ------------------------------------------------------------------ */
const lenis = new Lenis({ lerp: reduceMotion ? 1 : 0.085, smoothWheel: !reduceMotion });
lenis.stop();
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  const cat = categories.find((c) => c.slug === id);
  if (cat) { e.preventDefault(); openGallery(cat); return; }
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  e.preventDefault();
  lenis.scrollTo(target, { duration: 1.8 });
});

/* ------------------------------------------------------------------ */
/*  3. WebGL + loading                                                 */
/* ------------------------------------------------------------------ */
let gl = null;
try {
  const { GL } = await import('./gl.js');
  gl = new GL($('.gl'));
} catch (err) {
  console.warn('WebGL unavailable, using plain images.', err);
}

const heroPhotos = list(site.hero_photos).length ? list(site.hero_photos) : categories.map((c) => c.cover).filter(Boolean);
const domImages = $$('[data-gl] img').map((i) => i.getAttribute('src')).filter(Boolean);
const allUrls = [...heroPhotos, ...domImages];
const counter = { v: 0 };
const numEl = $('.loader__num');
const bar = $('.loader__bar i');
const setCount = (p) => gsap.to(counter, {
  v: p * 100, duration: 0.6, ease: 'power2.out', overwrite: true,
  onUpdate: () => { numEl.textContent = pad2(Math.round(counter.v)).padStart(3, RTL ? '۰' : '0'); bar.style.transform = `scaleX(${counter.v / 100})`; },
});
gsap.from('.loader__name span', { yPercent: 110, duration: 1.2, ease: 'expo.out' });

const fast = session.get('fast') === '1';
session.set('fast', '');
const loadImg = (url) => new Promise((res) => { const i = new Image(); i.onload = i.onerror = res; i.src = url; });
const minTime = new Promise((r) => setTimeout(r, fast ? 300 : 1400));
let loaded;
if (gl) loaded = gl.load(allUrls, setCount);
else {
  let done = 0;
  const u = [...new Set(allUrls)];
  loaded = Promise.all(u.map((url) => loadImg(url).then(() => setCount(++done / u.length))));
}
await Promise.all([loaded, minTime]);
setCount(1);
await new Promise((r) => setTimeout(r, fast ? 250 : 650));

if (gl) {
  gl.buildRing(heroPhotos);
  $$('[data-gl]').forEach((el) => {
    const img = $('img', el);
    const item = img && gl.addDomImage(el, img.getAttribute('src'));
    if (item) el._gl = item;
  });
  document.body.classList.add('gl-on');
  gsap.ticker.add((time) => { gl.scroll = lenis.progress || 0; gl.render(time, lenis.velocity || 0); });
}

/* ------------------------------------------------------------------ */
/*  4. Intro                                                           */
/* ------------------------------------------------------------------ */
const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
intro
  .to('.loader__name span, .loader__num', { yPercent: -110, duration: fast ? 0.5 : 0.9, ease: 'expo.in' })
  .to('.loader', { clipPath: 'inset(0 0 100% 0)', duration: fast ? 0.8 : 1.2, ease: 'expo.inOut' }, '-=0.2')
  .set('.loader', { display: 'none' })
  .from('.hero__title .word', { yPercent: 110, duration: 1.6, stagger: 0.12 }, '-=0.7')
  .from('.hero__meta > *', { opacity: 0, y: 20, duration: 1.2, stagger: 0.1 }, '-=1.2')
  .from('.nav > *', { opacity: 0, y: -16, duration: 1, stagger: 0.08 }, '<');
if (gl) intro.to(gl, { heroIntro: 1, duration: 2.6, ease: 'expo.out' }, fast ? 0.6 : 1.2);
intro.add(() => {
  document.body.classList.remove('is-loading');
  lenis.start();
  const cat = categories.find((c) => c.slug === location.hash.slice(1));
  if (cat) openGallery(cat);
}, fast ? 1 : 1.6);

/* ------------------------------------------------------------------ */
/*  5. Scroll animation                                                */
/* ------------------------------------------------------------------ */
ScrollTrigger.create({
  trigger: '.hero', start: 'top top', end: 'bottom bottom', scrub: true,
  onUpdate: (self) => { if (gl) gl.heroProgress = self.progress; },
});
gsap.to('.hero__title', {
  scrollTrigger: { trigger: '.hero', start: 'top top', end: '70% bottom', scrub: true },
  scale: 0.86, opacity: 0, filter: 'blur(8px)', transformOrigin: RTL ? 'right bottom' : 'left bottom', ease: 'none',
});
gsap.to('.hero__meta', { scrollTrigger: { trigger: '.hero', start: 'top top', end: '30% top', scrub: true }, opacity: 0 });
gsap.to('.intro__text .w', {
  opacity: 1, stagger: 0.08, ease: 'none',
  scrollTrigger: { trigger: '.intro__text', start: 'top 80%', end: 'bottom 45%', scrub: true },
});
$$('.big').forEach((h) => {
  if (h.closest('.gallery')) return;
  gsap.from(h, { yPercent: 30, opacity: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 88%' } });
});
$$('[data-gl]').forEach((el) => {
  const st = { trigger: el, start: 'top 92%' };
  if (el._gl) gsap.to(el._gl.mat.uniforms.uReveal, { value: 1, duration: 2.2, ease: 'expo.out', scrollTrigger: st });
  else gsap.from(el, { clipPath: 'inset(100% 0 0 0)', duration: 1.6, ease: 'expo.out', scrollTrigger: st });
});
$$('.work__item figcaption, .work__idx, .pack, .quotes blockquote, .faq details, .about__body p, .about__lists li, .book').forEach((el) => {
  gsap.from(el, { opacity: 0, y: 28, duration: 1.3, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 94%' } });
});

// portfolio: pinned horizontal scroll (mirrored for Persian)
const track = $('.series__track');
const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
gsap.to(track, {
  x: () => (RTL ? distance() : -distance()), ease: 'none',
  scrollTrigger: {
    trigger: '.series', pin: '.series__pin', start: 'top top', end: () => `+=${distance()}`,
    scrub: true, invalidateOnRefresh: true,
    onUpdate: (self) => { $('.series__progress i').style.transform = `scaleX(${self.progress})`; },
  },
});

const marquee = $('.marquee__inner');
gsap.ticker.add(() => {
  const v = Math.min(Math.abs(lenis.velocity || 0) / 20, 4);
  marquee.style.animationDuration = `${28 / (1 + v)}s`;
});
gsap.from('.contact__mail', { yPercent: 40, opacity: 0, duration: 1.6, ease: 'expo.out', scrollTrigger: { trigger: '.contact__mail', start: 'top 90%' } });
window.addEventListener('load', () => ScrollTrigger.refresh());
ScrollTrigger.refresh();

/* ------------------------------------------------------------------ */
/*  6. Cursor                                                          */
/* ------------------------------------------------------------------ */
const cursor = $('.cursor');
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.5, ease: 'power3' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.5, ease: 'power3' });
  window.addEventListener('pointermove', (e) => { xTo(e.clientX); yTo(e.clientY); });
  document.addEventListener('pointerover', (e) => {
    cursor.classList.toggle('is-view', !!e.target.closest('[data-view]'));
    cursor.classList.toggle('is-hover', !!e.target.closest('[data-hover], a, button, summary'));
  });
}

/* ------------------------------------------------------------------ */
/*  7. Category gallery                                                */
/* ------------------------------------------------------------------ */
const gal = $('.gallery');
const galGrid = $('[data-gallery-grid]');
let galOpen = false;
function openGallery(cat) {
  const photos = list(cat.photos);
  $('[data-gallery-title]').textContent = loc(cat, 'title');
  $('[data-gallery-desc]').textContent = loc(cat, 'description');
  $('[data-gallery-count]').textContent = T.photos(photos.length);
  galGrid.innerHTML = photos.map((src, i) => `<figure data-view data-i="${i}"><img src="${esc(src)}" alt="${esc(loc(cat, 'title'))} ${i + 1}" loading="lazy"></figure>`).join('');
  galGrid.onclick = (e) => {
    const f = e.target.closest('figure');
    if (f) openLightbox(photos.map((src) => ({ src, caption: loc(cat, 'title') })), +f.dataset.i);
  };
  gal.scrollTop = 0;
  gal.classList.add('is-open');
  gal.setAttribute('aria-hidden', 'false');
  galOpen = true;
  lenis.stop();
  if (location.hash !== `#${cat.slug}`) history.replaceState(null, '', `#${cat.slug}`);
  gsap.fromTo($$('.gallery__head > *'), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, stagger: 0.08, ease: 'expo.out', delay: 0.2 });
  gsap.fromTo($$('figure', galGrid), { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, stagger: 0.06, ease: 'expo.out', delay: 0.35 });
}
function closeGallery() {
  gal.classList.remove('is-open');
  gal.setAttribute('aria-hidden', 'true');
  galOpen = false;
  lenis.start();
  history.replaceState(null, '', location.pathname);
}
$('.gallery__close').addEventListener('click', closeGallery);
$('.gallery__back').addEventListener('click', () => { closeGallery(); lenis.scrollTo('#portfolio', { duration: 1.2 }); });
window.addEventListener('hashchange', () => {
  const cat = categories.find((c) => c.slug === location.hash.slice(1));
  if (cat) openGallery(cat);
});

/* ------------------------------------------------------------------ */
/*  8. Lightbox                                                        */
/* ------------------------------------------------------------------ */
const lb = $('.lightbox');
const lbImg = $('.lightbox__img');
const lbCap = $('.lightbox__caption');
let lbItems = [];
let current = 0;
const show = (i) => {
  current = (i + lbItems.length) % lbItems.length;
  const g = lbItems[current];
  lbImg.style.opacity = 0;
  const img = new Image();
  img.onload = () => { lbImg.src = g.src; lbImg.style.opacity = 1; };
  img.src = g.src;
  lbCap.textContent = `${g.caption}  ·  ${num(current + 1)} / ${num(lbItems.length)}`;
};
function openLightbox(items, i) {
  lbItems = items;
  show(i);
  lb.classList.add('is-open');
  lb.setAttribute('aria-hidden', 'false');
  lenis.stop();
}
const closeLightbox = () => { lb.classList.remove('is-open'); lb.setAttribute('aria-hidden', 'true'); if (!galOpen) lenis.start(); };
$$('[data-feature]').forEach((el) => el.addEventListener('click', () => {
  openLightbox(featured.map((w) => ({ src: w.image, caption: `${loc(w, 'title')} — ${loc(w, 'place')}` })), +el.dataset.feature);
}));
const step = (d) => show(current + (RTL ? -d : d));
$('.lightbox__close').addEventListener('click', closeLightbox);
$('.lightbox__prev').addEventListener('click', () => step(-1));
$('.lightbox__next').addEventListener('click', () => step(1));
lb.addEventListener('click', (e) => { if (e.target === lb) closeLightbox(); });
window.addEventListener('keydown', (e) => {
  if (lb.classList.contains('is-open')) {
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  } else if (galOpen && e.key === 'Escape') closeGallery();
});
let touchX = null;
lb.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
lb.addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  touchX = null;
});

/* ------------------------------------------------------------------ */
/*  9. Booking form                                                    */
/* ------------------------------------------------------------------ */
const form = $('.book');
const status = $('.book__status');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(form));
  if (d.botcheck) return;
  if (!d.name.trim() || !(d.phone.trim() || d.email.trim())) { status.textContent = T.form.required; return; }
  const text = [`${T.form.name}: ${d.name}`, `${T.form.phone}: ${d.phone}`, `${T.form.email}: ${d.email}`,
    `${T.form.type}: ${d.occasion}`, `${T.form.date}: ${d.date}`, '', d.message].join('\n');

  if (site.form_key) {               // free Web3Forms → email in the photographer's inbox
    const btn = $('.book__send');
    btn.disabled = true; btn.textContent = T.form.sending;
    try {
      const r = await fetch('https://api.web3forms.com/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ access_key: site.form_key, subject: `Booking request — ${d.occasion}`, from_name: d.name, ...d, botcheck: undefined }),
      });
      if (!r.ok) throw new Error(r.status);
      status.textContent = T.form.ok;
      form.reset();
    } catch {
      status.textContent = `${T.form.fail} ${site.email || site.phone || ''}`;
    }
    btn.disabled = false; btn.textContent = T.form.send;
  } else if (waLink) {                // no form service yet → continue on WhatsApp
    window.open(`${waLink}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  } else if (site.email) {
    location.href = `mailto:${site.email}?subject=${encodeURIComponent(`Booking — ${d.occasion}`)}&body=${encodeURIComponent(text)}`;
  }
});
