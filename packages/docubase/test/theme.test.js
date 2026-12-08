import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { main } from '../src/cli.js';
import { FONT_FILES } from '../src/build.js';

const quiet = { log: { log() {}, warn() {}, error() {} } };

test('the theme ships Geist, a brand mark and a black stage on the start page', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docubase-theme-'));
  await writeFile(path.join(root, 'docubase.config.json'), JSON.stringify({ title: 'élan docs' }));
  await writeFile(path.join(root, 'index.md'), '---\ndescription: Start here.\n---\n# Home\n\nHello.');
  await writeFile(path.join(root, 'guide.md'), '# Guide\n\nText.');
  assert.equal(await main(['build', root], quiet), 0);
  const out = path.join(root, 'dist');

  assert.equal(FONT_FILES.length, 10);
  for (const file of FONT_FILES) await access(path.join(out, 'assets', 'fonts', file));
  const css = await readFile(path.join(out, 'assets', 'docubase.css'), 'utf8');
  assert.match(css, /font-family: "Geist"; font-style: normal; font-weight: 400;[^}]*url\(fonts\/geist-latin-400-normal\.woff2\)/);
  assert.match(css, /font-family: "Geist Mono"; font-style: normal; font-weight: 400;[^}]*url\(fonts\/geist-mono-latin-400-normal\.woff2\)/);
  assert.ok(!/https?:\/\//.test(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("data:[^"]*"\)/g, '')), 'the stylesheet loads nothing from other servers');

  const home = await readFile(path.join(out, 'index.html'), 'utf8');
  assert.match(home, /<span class="brand-mark" aria-hidden="true">É<\/span>élan docs/);
  assert.match(home, /<article class="prose is-home">\n<header class="page-hero">\n<h1 class="page-title">Home<\/h1>\n<p class="lead">Start here\.<\/p>/);
  assert.match(home, /<link rel="preload" href="\/assets\/fonts\/geist-latin-400-normal\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.match(home, /<style>:root\{--accent:#fbff54;--on-accent:#111112;--accent-text:#[0-9a-f]{6};--accent-text-dark:#fbff54;--accent-wash:rgba\(251, 255, 84, 0\.75\);--accent-glow:rgba\(251, 255, 84, 0\.28\)\}<\/style>/, 'yellow is the default accent, with dark text on it');

  const guide = await readFile(path.join(out, 'guide', 'index.html'), 'utf8');
  assert.ok(!guide.includes('page-hero'), 'other pages keep a plain heading');
});

test('blog mode lists dated posts newest first, links them in order and writes an Atom feed', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docubase-blog-'));
  await writeFile(path.join(root, 'docubase.config.json'), JSON.stringify({ title: 'Notes', blog: true, siteUrl: 'https://example.com' }));
  await writeFile(path.join(root, 'index.md'), '---\ntitle: Notes\ndescription: All the notes.\n---\n');
  await writeFile(path.join(root, 'first.md'), '---\ntitle: First <post>\ndate: 2026-01-02\nauthor: Ana\ndescription: The first one.\n---\n\nHello & welcome.');
  await writeFile(path.join(root, 'second.md'), '---\ntitle: Second\ndate: "2026-03-04"\n---\n\nMore.');
  await writeFile(path.join(root, 'about.md'), '# About\n\nNot a post, no date.');
  assert.equal(await main(['build', root], quiet), 0);
  const out = path.join(root, 'dist');

  const home = await readFile(path.join(out, 'index.html'), 'utf8');
  assert.match(home, /<body class="layout-blog">/);
  assert.ok(!home.includes('class="sidebar"'), 'a blog has no sidebar');
  const order = [...home.matchAll(/<span class="post-item-title">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(order, ['Second', 'First &lt;post&gt;'], 'newest first, titles escaped');
  assert.ok(!home.includes('post-item-title">About'), 'pages without a date are not posts');
  assert.match(home, /<link rel="alternate" type="application\/atom\+xml" title="Notes" href="\/feed\.xml">/);

  const first = await readFile(path.join(out, 'first', 'index.html'), 'utf8');
  assert.match(first, /<p class="post-meta"><time datetime="2026-01-02">January 2, 2026<\/time>/);
  assert.match(first, /<span>Ana<\/span>/);
  assert.match(first, /<a class="next" href="\/second\/" rel="next"><small>Newer<\/small>Second<\/a>/);

  const feed = await readFile(path.join(out, 'feed.xml'), 'utf8');
  assert.match(feed, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/);
  assert.match(feed, /<title>First &lt;post&gt;<\/title>\n    <link href="https:\/\/example.com\/first\/"\/>/);
  assert.match(feed, /<updated>2026-03-04T00:00:00Z<\/updated>/);
  assert.ok(feed.indexOf('Second') < feed.indexOf('First'), 'newest entry first');
  assert.match(feed, /Hello &amp;(amp|#x26);/, "content is escaped HTML");
});

test('a bad post date stops the build and names the file', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docubase-blog-bad-'));
  await writeFile(path.join(root, 'docubase.config.json'), JSON.stringify({ blog: true }));
  await writeFile(path.join(root, 'post.md'), '---\ndate: next tuesday\n---\n# Post');
  const errors = [];
  assert.equal(await main(['build', root], { log: { log() {}, warn() {}, error: (m) => errors.push(String(m)) } }), 1);
  assert.match(errors.join('\n'), /post\.md: frontmatter "date" must be a date such as 2026-11-20/);
});

test('pages carry a canonical URL, Open Graph and X card tags, and structured data', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docubase-seo-'));
  await writeFile(path.join(root, 'docubase.config.json'), JSON.stringify({ title: 'Docs', siteUrl: 'https://docs.example.com', base: '/docs/', socialImage: '/og/{page}.png', twitter: 'example' }));
  await writeFile(path.join(root, 'index.md'), '---\ndescription: Start here.\n---\n# Home');
  await writeFile(path.join(root, 'setup.md'), '---\ndescription: Set it up.\nimage: https://cdn.example.com/setup.png\n---\n# Set "up"');
  await writeFile(path.join(root, 'plain.md'), '# Plain');
  assert.equal(await main(['build', root], quiet), 0);
  const out = path.join(root, 'dist');

  const plain = await readFile(path.join(out, 'plain', 'index.html'), 'utf8');
  assert.match(plain, /<link rel="canonical" href="https:\/\/docs\.example\.com\/docs\/plain\/">/);
  assert.match(plain, /<meta property="og:url" content="https:\/\/docs\.example\.com\/docs\/plain\/">/);
  assert.match(plain, /<meta property="og:image" content="https:\/\/docs\.example\.com\/og\/plain\.png">/);
  assert.match(plain, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(plain, /<meta name="twitter:site" content="@example">/);
  const ld = JSON.parse(plain.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)[1]);
  assert.equal(ld['@type'], 'TechArticle');
  assert.equal(ld.headline, 'Plain');
  assert.equal(ld.isPartOf.url, 'https://docs.example.com/docs/');

  const setup = await readFile(path.join(out, 'setup', 'index.html'), 'utf8');
  assert.match(setup, /<meta property="og:image" content="https:\/\/cdn\.example\.com\/setup\.png">/, 'frontmatter image wins');
  assert.match(setup, /<meta property="og:image:alt" content="Set &quot;up&quot; · Docs">/);

  const home = await readFile(path.join(out, 'index.html'), 'utf8');
  assert.match(home, /og\/index\.png/);
  assert.equal(JSON.parse(home.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)[1])['@type'], 'WebSite');

  const missing = await readFile(path.join(out, '404.html'), 'utf8');
  assert.ok(!missing.includes('rel="canonical"'), 'the not found page has no canonical URL');
});

test('without a siteUrl there is no canonical URL and relative images are left out', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docubase-seo-'));
  await writeFile(path.join(root, 'docubase.config.json'), JSON.stringify({ title: 'Docs', socialImage: 'og.png' }));
  await writeFile(path.join(root, 'index.md'), '# Home');
  const warnings = [];
  assert.equal(await main(['build', root], { log: { log() {}, warn: (m) => warnings.push(m), error() {} } }), 0);
  const home = await readFile(path.join(root, 'dist', 'index.html'), 'utf8');
  assert.ok(!home.includes('rel="canonical"'));
  assert.ok(!home.includes('og:image'));
  assert.match(home, /<meta name="twitter:card" content="summary">/);
  assert.ok(warnings.some((w) => /siteUrl/.test(String(w))), 'the build warns that siteUrl is needed');
});
