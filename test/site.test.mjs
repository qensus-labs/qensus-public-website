import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(root, 'dist');
const json = p => JSON.parse(readFileSync(join(root, p), 'utf8'));
const files = readdirSync(dist, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => statSync(join(dist, f)).isFile());
const pages = files.filter(f => f.endsWith('.html')).map(f => ({ f, html: readFileSync(join(dist, f), 'utf8') }));
const attrs = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map(m => m[1].replaceAll('&amp;', '&'));
const ids = new Map(pages.map(p => [p.f, new Set(attrs(p.html, 'id'))]));
const cfg = json('site.config.json');

test('the build has the pages a site needs', () => {
  for (const f of ['index.html', '404.html', '.htaccess', 'robots.txt', 'sitemap.xml', 'favicon.svg', ...cfg.languages.filter(l => l !== cfg.defaultLanguage).map(l => `${l}/index.html`)]) assert.ok(files.includes(f), f);
});

test('links, images and anchors resolve', () => {
  const broken = [];
  for (const { f, html } of pages) for (const raw of [...attrs(html, 'href'), ...attrs(html, 'src')]) {
    if (/^(https?:|mailto:)/.test(raw)) continue;
    const [path, anchor] = raw.split('?')[0].split('#');
    let target = path ? posix.normalize(path.startsWith('/') ? path.slice(1) || '.' : posix.join(posix.dirname(f), path)) : f;
    if (target.startsWith('..')) { broken.push(`${f}: ${raw}`); continue; }
    if (existsSync(join(dist, target)) && statSync(join(dist, target)).isDirectory()) target = posix.join(target, 'index.html');
    if (!files.includes(target) || (anchor && !ids.get(target)?.has(anchor))) broken.push(`${f}: ${raw}`);
  }
  assert.deepEqual(broken, []);
});

test('every page is well formed for people and search engines', () => {
  for (const { f, html } of pages) {
    assert.match(html, /^<!DOCTYPE html>\n<html lang="[a-z]{2}">/, f);
    assert.match(html, /<title>[^<]+<\/title>/, f);
    assert.match(html, /<meta name="description" content="[^"]+">/, f);
    assert.equal(html.match(/<h1[ >]/g)?.length, 1, `${f}: one h1`);
    const all = attrs(html, 'id');
    assert.equal(new Set(all).size, all.length, `${f}: an id is used twice`);
    assert.ok(!/\b(undefined|\[object Object\])\b/.test(html.replace(/<pre[\s\S]*?<\/pre>/g, '')), `${f}: missing text`);
    for (const img of html.match(/<img[^>]*>/g) || []) assert.match(img, /\salt="/, `${f}: image without alt`);
  }
});

// The old WordPress site was abused for hidden spam links. Nothing here needs these constructs.
test('no inline code, hidden blocks, embeds or insecure links', () => {
  for (const { f, html } of pages) {
    const tags = html.match(/<[a-z][^>]*>/gi) || [];
    for (const t of tags) {
      assert.ok(!/\s(style|on[a-z]+)=/i.test(t), `${f}: ${t}`);
      assert.ok(!/^<(iframe|object|embed|style|base)\b/i.test(t), `${f}: ${t}`);
      if (/^<script\b/i.test(t)) assert.match(t, /\ssrc="[^":]+"/, `${f}: ${t}`);
    }
    for (const u of [...attrs(html, 'href'), ...attrs(html, 'src')]) assert.ok(!/^(http|javascript|data):/i.test(u) && !u.startsWith('//'), `${f}: ${u}`);
  }
});

test('translations have the same fields as the default language', () => {
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]).sort();
  const base = keys(json(`content/${cfg.defaultLanguage}.json`));
  for (const l of cfg.languages) assert.deepEqual(keys(json(`content/${l}.json`)), base, l);
});

test('redirects lead to a page of the site and do not hide one', () => {
  const htaccess = readFileSync(join(dist, '.htaccess'), 'utf8');
  for (const [from, to] of Object.entries(cfg.redirects || {})) {
    const target = to.slice(1);
    assert.ok(files.includes(target) || files.includes(posix.join(target, 'index.html')), `${from}: ${to} is not in the build`);
    const own = from.replace(/^\/|\*$/g, '');
    assert.ok(!files.some(f => from.endsWith('*') ? f.startsWith(own) : f === own || f === posix.join(own, 'index.html')), `${from} would hide a page of the site`);
    assert.ok(htaccess.includes(` ${to}\n`), `${from}: not in .htaccess`);
  }
});

test('drafts are not in the build', () => {
  for (const f of readdirSync(join(root, 'content/courses'))) {
    if (json(`content/courses/${f}`).draft) assert.ok(!existsSync(join(dist, 'training', f.replace(/^_|\.json$/g, ''))), f);
  }
});
