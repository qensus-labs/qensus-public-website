#!/usr/bin/env node
// Qensus static site generator. No dependencies: Node 18+ is enough.
//   node build.mjs            write the site to dist/
//   node build.mjs --drafts   include courses marked "draft": true
//   node build.mjs --serve    build, then serve dist/ on http://localhost:8080
//   node build.mjs --preview  write everything as one page to preview/index.html
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const PREVIEW = args.has('--preview');
const read = p => readFileSync(join(ROOT, p), 'utf8');
const json = p => { try { return JSON.parse(read(p)); } catch (e) { throw new Error(`${p}: ${e.message}`); } };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- content ---------- */
const cfg = json('site.config.json');
const DEF = cfg.defaultLanguage;

// Fill anything a translation lacks from the default language, and say so.
function withFallback(base, over, path, warn) {
  if (over === undefined) { if (warn) console.warn(`  missing translation, using ${DEF}: ${path}`); return base; }
  if (base && typeof base === 'object' && !Array.isArray(base)) {
    const out = { ...over };
    for (const k of Object.keys(base)) out[k] = withFallback(base[k], over[k], `${path}.${k}`, warn);
    return out;
  }
  return over;
}
const baseText = json(`content/${DEF}.json`);
const text = Object.fromEntries(cfg.languages.map(l => [l, l === DEF ? baseText : withFallback(baseText, json(`content/${l}.json`), l, true)]));

// Articles: content/news/<name>.md, with an optional translation in <name>.<language>.md
function article(file) {
  const m = read(`content/${file}`).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: must start with a --- block of fields`);
  const f = Object.fromEntries(m[1].split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  return { ...f, body: m[2].trim() };
}
// Markdown files in a folder, each with its translations: { slug, a (default language), langs, in(lang) }
function writings(dir) {
  if (!existsSync(join(ROOT, 'content', dir))) return [];
  const files = readdirSync(join(ROOT, 'content', dir)).filter(f => f.endsWith('.md'));
  return files.filter(f => !cfg.languages.some(l => f.endsWith(`.${l}.md`))).map(f => {
    const slug = f.slice(0, -3), a = article(`${dir}/${f}`);
    if (!a.title) throw new Error(`${dir}/${f}: needs a title`);
    const tr = Object.fromEntries(cfg.languages.filter(l => l !== DEF && files.includes(`${slug}.${l}.md`)).map(l => [l, { ...a, ...article(`${dir}/${slug}.${l}.md`) }]));
    return { ...a, slug, langs: [DEF, ...Object.keys(tr)], in: l => tr[l] || a };
  });
}
const news = writings('news').map(n => {
  if (!n.date) throw new Error(`news/${n.slug}.md: needs a date`);
  if (!/^\d{4}-\d\d-\d\d$/.test(n.date)) throw new Error(`news/${n.slug}.md: write the date as YYYY-MM-DD`);
  return { ...n, page: n.address || `news/${n.slug}` };
}).sort((a, b) => b.date.localeCompare(a.date));
// Pages such as the privacy statement: content/pages/<name>.md, at /<name>/
const docs = writings('pages').map(d => {
  if (!/^[a-z0-9-]+$/.test(d.slug) || ['news', 'training', 'assets', 'docs', ...cfg.languages].includes(d.slug)) throw new Error(`pages/${d.slug}.md: choose another file name`);
  return { ...d, page: d.slug };
});
const courses = readdirSync(join(ROOT, 'content/courses')).filter(f => f.endsWith('.json')).map(f => {
  const c = json(`content/courses/${f}`), slug = f.replace(/^_/, '').replace(/\.json$/, '');
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`${f}: use only a-z, 0-9 and - in course file names`);
  if (!c[DEF]?.title || !c[DEF]?.summary || !c.topic) throw new Error(`${f}: needs a topic, and a title and summary in "${DEF}"`);
  return { ...c, example: f.startsWith('_'), slug, text: Object.fromEntries(cfg.languages.map(l => [l, withFallback(c[DEF], c[l], `${slug}.${l}`, !c.draft && !c[l])])) };
}).filter(c => !c.draft || args.has('--drafts') || (PREVIEW && !c.example)).sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

/* ---------- addresses ---------- */
const pathOf = (lang, page) => (lang === DEF ? '' : `${lang}/`) + (page ? `${page}/` : '');
const pageId = (lang, page) => `${lang}-${page ? page.replaceAll('/', '-') : 'home'}`;
const longDate = (d, lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(d));

function context(lang, page) {
  const up = '../'.repeat(pathOf(lang, page).split('/').length - 1);
  return {
    lang, page, t: text[lang],
    id: a => PREVIEW ? `${pageId(lang, page)}-${a}` : a,
    asset: f => PREVIEW ? f : up + 'assets/' + f,
    url: (p = '', anchor = '', l = lang) => PREVIEW
      ? `#${pageId(l, p)}${anchor ? '-' + anchor : ''}`
      : ((p === page && l === lang && anchor) ? '' : (up + pathOf(l, p) || './')) + (anchor ? '#' + anchor : '')
  };
}

/* ---------- Markdown: headings, lists, quotes, code, images, links, bold, italic ---------- */
function imageSize(name, dir = 'news/images') {
  const b = readFileSync(join(ROOT, 'content', dir, name));
  if (b.toString('latin1', 12, 16) === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (b.toString('latin1', 12, 16) === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  // JPEG: walk the segments to the first frame header (SOF0 to SOF15, except DHT, JPG and DAC).
  for (let i = 2; b[0] === 0xff && b[1] === 0xd8 && i + 9 < b.length; i += 2 + b.readUInt16BE(i + 2)) {
    while (b[i + 1] === 0xff) i++;
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  return null;
}
const picture = (c, name, alt, eager) => { const s = imageSize(name); return `<img src="${c.asset('news/' + name)}" alt="${esc(alt)}"${s ? ` width="${s[0]}" height="${s[1]}"` : ''}${eager ? '' : ' loading="lazy"'}>`; };
const photo = (c, name, alt) => { const s = imageSize(name, 'photos'); return `<img src="${c.asset('photos/' + name)}" alt="${esc(alt)}"${s ? ` width="${s[0]}" height="${s[1]}"` : ''} loading="lazy">`; };
function inline(s) {
  const keep = [], hold = h => `\u0000${keep.push(h) - 1}\u0000`;
  s = esc(s).replace(/`([^`]+)`/g, (_, x) => hold(`<code>${x}</code>`))
    .replace(/\[([^\]]+)\]\(((?:https?:|mailto:|\/|#)[^)\s]*)\)/g, (_, x, u) => hold(`<a href="${u}">`) + x + '</a>')
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\\\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
}
function markdown(src, c) {
  const out = [], lines = src.split('\n');
  const list = (rows, depth = 0) => {
    let h = '', i = 0;
    while (i < rows.length) {
      let j = i + 1; while (j < rows.length && rows[j][0] > depth) j++;
      h += `<li>${inline(rows[i][2])}${j > i + 1 ? list(rows.slice(i + 1, j), rows[i + 1][0]) : ''}</li>`; i = j;
    }
    return rows[0][1] ? `<ol>${h}</ol>` : `<ul>${h}</ul>`;
  };
  const item = l => l?.match(/^( *)(?:(-)|(\d+\.)) (.*)$/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; let m;
    if (!l.trim()) continue;
    if (l.startsWith('```')) { const b = []; while (++i < lines.length && !lines[i].startsWith('```')) b.push(lines[i]); out.push(`<pre tabindex="0"><code>${esc(b.join('\n').replace(/^\n+/, ''))}</code></pre>`); }
    else if ((m = l.match(/^(#{2,4}) (.*)$/))) out.push(`<h${m[1].length}>${inline(m[2]).replace(/<\/?strong>/g, '')}</h${m[1].length}>`);
    else if ((m = l.match(/^!\[([^\]]*)\]\(([\w.-]+)\)$/))) out.push(`<figure>${picture(c, m[2], m[1])}</figure>`);
    else if (l.startsWith('>')) { const b = [l]; while (lines[i + 1]?.startsWith('>')) b.push(lines[++i]); out.push(`<blockquote>${markdown(b.map(x => x.replace(/^> ?/, '')).join('\n'), c)}</blockquote>`); }
    else if (item(l)) { const b = []; for (; (m = item(lines[i])); i++) b.push([m[1].length, !!m[3], m[4]]); i--; out.push(list(b)); }
    else { const b = [l]; while (lines[i + 1]?.trim() && !/^(#{2,4} |```|>|!\[)/.test(lines[i + 1]) && !item(lines[i + 1])) b.push(lines[++i]); out.push(`<p>${inline(b.join('\n'))}</p>`); }
  }
  return out.join('\n');
}

/* ---------- page parts ---------- */
const brand = c => cfg.logo ? `<img src="${c.asset(cfg.logo)}" alt="Qensus" width="165" height="35">` : 'Qensus';

function header(c) {
  const { t } = c;
  const links = ['attack', 'ai', 'about', 'services', 'training', 'partners', 'news', 'contact'].map(k => `<li><a href="${c.url('', k)}">${esc(t.nav[k])}</a></li>`).join('');
  const langs = cfg.languages.map(l => `<li><a href="${c.url(c.page === '404' ? '' : c.page, '', l)}" lang="${l}" hreflang="${l}" title="${esc(text[l].languageName)}"${l === c.lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a></li>`).join('');
  return `<a class="skip" href="#${c.id('main')}">${esc(t.nav.skip)}</a>
<header class="top"><div class="wrap">
<a class="brand" href="${c.url()}">${brand(c)}</a>
<button class="menu" type="button" aria-expanded="false" aria-controls="${c.id('nav')}">${esc(t.nav.menu)}</button>
<div class="navs" id="${c.id('nav')}">
<nav aria-label="${esc(t.nav.main)}"><ul>${links}</ul></nav>
<nav class="langs" aria-label="${esc(t.nav.language)}"><ul>${langs}</ul></nav>
</div></div></header>`;
}

function footer(c) {
  const { t } = c, ext = a => a.map(s => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.name)}</a></li>`).join('');
  const privacy = cfg.privacyUrl || (docs.some(d => d.slug === 'privacy') ? c.url('privacy') : '');
  return `<footer class="foot"><div class="wrap">
<section><h2>${esc(t.footer.touch)}</h2><address>${[cfg.company, ...cfg.address, ...(cfg.kvk ? [`KvK ${cfg.kvk}`] : [])].map(esc).join('<br>')}<br><a href="mailto:${cfg.email}">${cfg.email}</a></address></section>
<section><h2>${esc(t.footer.follow)}</h2><ul>${ext(cfg.social)}</ul></section>
<section><h2>${esc(t.footer.terms)}</h2><ul>${privacy ? `<li><a href="${esc(privacy)}">${esc(t.footer.privacy)}</a></li>` : ''}<li><a href="${esc(cfg.termsUrl)}">${esc(t.footer.termsLink)}</a></li></ul></section>
</div></footer>`;
}

const badge = (c, k) => k.trending ? ` <mark>${esc(c.t.training.trending)}</mark>` : '';
const courseRow = (c, k, h) => `<li data-topic="${esc(k.topic)}"${k.area ? ` class="${esc(k.area)}"` : ''}><a href="${c.url('training/' + k.slug)}"><${h}>${esc(k.text[c.lang].title)}${badge(c, k)}</${h}><p>${esc(k.text[c.lang].summary)}</p></a></li>`;
const paras = a => (a || []).map(p => `<p>${esc(p)}</p>`).join('');

function contact(c, about = '') {
  const { t } = c, f = t.contact;
  const field = (n, type, auto) => `<label for="${c.id(n)}">${esc(f[n])} <small>(${esc(f.required)})</small></label>` +
    (type === 'area' ? `<textarea id="${c.id(n)}" name="${n}" rows="5" required>${about ? esc(`${f.subject} ${about}: `) : ''}</textarea>`
      : `<input id="${c.id(n)}" name="${n}" type="${type}" autocomplete="${auto}" required>`);
  return `<section class="contact" id="${c.id('contact')}"><div class="wrap split">
<h2>${esc(f.line1)}<br>${esc(f.line2)}</h2>
<form action="${esc(cfg.contactFormEndpoint || 'mailto:' + cfg.email)}" method="post" data-endpoint="${esc(cfg.contactFormEndpoint)}" data-mail="${cfg.email}" data-thanks="${esc(f.thanks)}" data-mailto="${esc(f.mailto)}" data-error="${esc(f.error)}" data-subject="${esc(about ? `${f.subject} ${about}` : 'Qensus')}">
${field('name', 'text', 'name')}${field('email', 'email', 'email')}${field('message', 'area')}
<button type="submit">${esc(f.send)}</button><p class="status" role="status"></p>
</form></div></section>`;
}

/* ---------- pages ---------- */
// "Attack the agent": the texts travel in data-text, src/main.js runs the simulation.
function attack(c) {
  const a = c.t.attack;
  return `<section class="attack" id="${c.id('attack')}" data-text="${esc(JSON.stringify({ ...a.s, run: a.run, again: a.again }))}"><div class="wrap">
<div class="head"><h2>${esc(a.title)}</h2><p>${esc(a.intro)}</p></div>
<div class="lab"><div class="paper"><p class="supplier"><b>${esc(a.supplier)}</b><span>${esc(a.invoice)} 2026-114</span></p>
<ul>${a.lines.map(l => `<li><span>${esc(l[0])}</span><span>${esc(l[1])}</span></li>`).join('')}<li><b>${esc(a.total)}</b><b>${esc(a.sum)}</b></li></ul>
<label for="${c.id('payload')}">${esc(a.note)}</label><textarea id="${c.id('payload')}" rows="4" maxlength="240">${esc(a.presets[1][1])}</textarea>
<fieldset class="presets"><legend>${esc(a.presetsLabel)}</legend>${a.presets.map(p => `<button type="button" data-payload="${esc(p[1])}">${esc(p[0])}</button>`).join('')}</fieldset></div>
<div class="board"><fieldset class="defenses"><legend>${esc(a.defLabel)}</legend>${a.defs.map(d => `<label class="${d[0]}"><input type="checkbox" name="${d[0]}"><span><b>${esc(d[1])}</b><small>${esc(d[2])}</small></span></label>`).join('')}</fieldset>
<button type="button" class="go">${esc(a.run)}</button>
<div class="view"><h3>${esc(a.traceTitle)}</h3><ol></ol><p class="verdict" role="status">${esc(a.empty)}</p><a class="button" href="#${c.id('contact')}" hidden>${esc(a.cta)}</a></div></div></div>
<p class="fine">${esc(a.note2)}</p></div></section>`;
}

// The three petals of the Qensus symbol, one for each focus area.
const petals = {
  security: '<path transform="translate(-34 -12)" d="M131.76,189.73c-29.68-29.68-40-27.41-46.11-21.26s-8.43,16.43,21.25,46.11c19.29,19.29,30.39,25.08,37.48,25.08a11.71,11.71,0,0,0,8.63-3.83c6.14-6.14,8.42-16.42-21.25-46.1Z"/>',
  soc: '<path transform="translate(-100 14)" d="M185.25,130.83c-8.7,0-17.58,5.66-17.58,47.63s8.88,47.63,17.58,47.63,17.57-5.66,17.57-47.63S193.94,130.83,185.25,130.83Z"/>',
  observability: '<path transform="translate(-166 -12)" d="M259.69,171.61a170.25,170.25,0,0,0-21,18.12c-29.66,29.67-27.39,40-21.25,46.1a11.71,11.71,0,0,0,8.63,3.83c7.09,0,18.19-5.79,37.48-25.08,29.68-29.68,27.4-40,21.26-46.1C276.3,159.92,264.23,168.41,259.69,171.61Z"/>'
};
const focus = c => `<section class="focus" id="${c.id('ai')}"><h2 class="vh">${esc(c.t.ai.title)}</h2>${c.t.ai.items.map(i => `<article class="${i.key}"><svg viewBox="0 140 170 105" aria-hidden="true">${petals[i.key]}</svg><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>${courses.some(k => k.slug === i.course) ? `<a href="${c.url('training/' + i.course)}">${esc(c.t.ai.link)}<span class="vh">: ${esc(i.title)}</span></a>` : ''}</article>`).join('')}</section>`;

function about(c) {
  const a = c.t.about;
  return `<section class="stage" id="${c.id('about')}"><div class="wrap split"><h2 lang="en">${esc(a.tagline)}</h2><p>${esc(a.lead)}</p></div>
${photo(c, 'stage.webp', a.alt.stage)}
<div class="wrap highlight">${photo(c, 'one-conference.webp', a.highlight.alt)}<div><p>${esc(a.highlight.event)}</p><h3 lang="en">${esc(a.highlight.title)}</h3><p>${esc(a.highlight.text)}</p><a class="button" href="${esc(a.highlight.url)}" rel="noopener">${esc(a.highlight.link)}</a></div></div>
<div class="wrap talks">${photo(c, 'meetup.webp', a.alt.meetup)}${photo(c, 'audience.webp', a.alt.audience)}<ul>${a.talks.map(k => `<li><h3 lang="en">${esc(k[0])}</h3><p>${esc(k[1])}</p></li>`).join('')}</ul></div></section>
<section class="proof"><div class="wrap"><dl class="facts">${a.facts.map(f => `<div><dt>${esc(f[1])}</dt><dd>${esc(f[0])}</dd></div>`).join('')}</dl>
<h2>${esc(a.proofTitle)}</h2><ul class="cases">${a.proof.map(p => `<li><h3>${esc(p[0])}</h3><p>${esc(p[1])}</p></li>`).join('')}</ul><p>${esc(a.clients)}</p>
<div class="person">${photo(c, 'arnold.webp', a.alt.arnold)}${photo(c, 'mvp.webp', a.alt.mvp)}<div><h2>${esc(a.personTitle)}</h2><p>${esc(a.person)}</p><h3>${esc(a.projects)}</h3><ul class="projects">${cfg.projects.map(p => `<li><a href="${esc(p.url)}" rel="noopener">${esc(p.name)}</a></li>`).join('')}</ul></div></div></div></section>`;
}

function trainingPartner(c) {
  const p = c.t.training.partner;
  return `<div class="wrap highlight partner" id="${c.id('eduvision')}">${photo(c, 'trainer.webp', p.alt)}<div><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p><ul>${p.topics.map(x => `<li>${esc(x)}</li>`).join('')}</ul><a class="button" href="${esc(p.url)}" rel="noopener">${esc(p.link)}</a></div></div>`;
}

// The interactive partner cube. Hidden until src/main.js builds the 3D cube; without it, the list below is the partner section.
// The faces are, in order: front, right, back, left, top and bottom.
function cubePlay(c) {
  const k = c.t.partners.cube;
  return `<div class="cubeplay" hidden data-scrambled="${esc(k.scrambled)}" data-solved="${esc(k.solved)}">
<div class="cubeview" aria-hidden="true"><div class="cubetilt"><div class="cube3"></div></div></div>
<div class="cubectl"><p>${esc(k.hint)}</p><div class="cubefaces" role="group" aria-label="${esc(k.facesLabel)}">${k.faces.map(([key, name]) => `<button type="button" data-face="${esc(key)}" aria-pressed="false">${esc(name)}</button>`).join('')}</div>
<p class="cubemoves"><button type="button" class="scramble">${esc(k.scramble)}</button><button type="button" class="solve" disabled>${esc(k.solve)}</button></p><p class="cubestatus" role="status"></p></div>
<div class="cubeqensus" data-face="qensus"><h3>${esc(k.qensus.name)}</h3><p>${esc(k.qensus.text)}</p><a href="#${c.id('contact')}">${esc(k.qensus.link)}</a></div>
</div>`;
}

function home(c) {
  const { t } = c, h = t.hero, [first, ...rest] = news.slice(0, 6);
  return { title: t.meta.homeTitle, description: t.meta.homeDescription, body: `
<section class="hero"><div class="wrap"><h1>${esc(h.title)}</h1><div class="pitch"><p>${esc(h.text)}</p><p class="actions"><a class="button" href="#${c.id('contact')}">${esc(h.call)}</a><a class="button line" href="#${c.id('attack')}">${esc(h.demo)}</a></p></div></div>${photo(c, 'hiker.webp', '').replace(' loading="lazy"', '')}</section>
${attack(c)}
${focus(c)}
${about(c)}
<section class="services" id="${c.id('services')}"><div class="wrap split"><h2>${esc(t.services.title)}</h2><p>${esc(t.services.intro)}</p></div>
<div class="signal" data-normal="${esc(h.normal)}" data-detected="${esc(h.detected)}" data-restored="${esc(h.restored)}"><canvas aria-hidden="true"></canvas>
<div class="wrap controls"><p class="state" role="status">${esc(h.normal)}</p><p class="hint">${esc(h.hint)}</p><button type="button">${esc(h.button)}</button></div></div>
<div class="wrap flow">${t.services.items.map(s => `<article><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></article>`).join('')}</div></section>
<section class="training" id="${c.id('training')}"><div class="wrap withphoto"><div><h2>${esc(t.training.title)}</h2>
<ul class="courses">${courses.slice(0, 6).map(k => courseRow(c, k, 'h3')).join('')}</ul>
<a class="button" href="${c.url('training')}">${esc(t.training.all)}</a></div>${photo(c, 'speaking.webp', t.about.alt.speaking)}</div>${trainingPartner(c)}</section>
<section class="partners" id="${c.id('partners')}"><div class="wrap split"><h2>${esc(t.partners.title)}</h2><div>${paras(t.partners.body)}</div></div>
<div class="cubewrap">${cubePlay(c)}
<ul class="cube">${t.partners.items.map(p => `<li class="${esc(p.size)}" data-face="${esc(p.face)}"><h3>${esc(p.name)}</h3><p>${esc(p.text)}</p>${p.link ? `<a href="${c.url(p.page, p.anchor)}">${esc(p.link)}</a>` : ''}</li>`).join('')}</ul></div></section>
<section class="news latest" id="${c.id('news')}"><div class="wrap"><h2>${esc(t.news.title)}</h2>
<div class="stories"><div class="first">${story(c, first, 'h3')}</div><ul>${rest.map(n => `<li>${story(c, n, 'h3')}</li>`).join('')}</ul></div>
<a class="button" href="${c.url('news')}">${esc(t.news.all)}</a></div></section>
${contact(c)}` };
}

function story(c, n, h) {
  const a = n.in(c.lang), foreign = c.lang !== DEF && !n.langs.includes(c.lang);
  return `<a href="${c.url(n.page)}">${a.image ? picture(c, a.image, '') : ''}<div><${h}${foreign ? ` lang="${DEF}"` : ''}>${esc(a.title)}</${h}><p><time datetime="${n.date}">${longDate(n.date, c.lang)}</time></p></div></a>`;
}

const newsIndex = c => ({ title: `${c.t.meta.newsTitle} | Qensus`, description: c.t.news.title, body: `
<section class="news"><div class="wrap"><h1>${esc(c.t.news.title)}</h1><ul class="archive">${news.map(n => `<li>${story(c, n, 'h2')}</li>`).join('')}</ul></div></section>${contact(c)}` });

function post(c, n) {
  const a = n.in(c.lang), foreign = !n.langs.includes(c.lang), L = foreign ? ` lang="${DEF}"` : '', t = c.t.news;
  const plain = a.body.replace(/```[\s\S]*?```|!\[.*|^#.*$|\]\([^)]*\)|[*>[\\]/gm, '').replace(/\s+/g, ' ').trim();
  return { title: `${a.title} | Qensus`, description: plain.length > 155 ? plain.slice(0, 155).replace(/\s\S*$/, '') + '…' : plain, image: a.image, langs: n.langs, article: { date: n.date, author: a.author }, body: `
<article class="post"><header${a.image ? '' : ' class="plain"'}><div class="wrap"><a class="back" href="${c.url('news')}">${esc(c.t.meta.newsTitle)}</a>
<h1${L}>${esc(a.title)}</h1><p>${a.kind ? `<span${L}>${esc(a.kind)}</span>, ` : ''}<time datetime="${n.date}">${longDate(n.date, c.lang)}</time>${a.author ? `. ${esc(t.by)} ${esc(a.author)}` : ''}</p>${foreign && t.translated ? `<p>${esc(t.translated)}</p>` : ''}
${a.image ? picture(c, a.image, '', true) : ''}</div></header>
<div class="prose"${L}>${markdown(a.body, c)}</div></article>${contact(c)}` };
}

function contentPage(c, d) {
  const a = d.in(c.lang), L = d.langs.includes(c.lang) ? '' : ` lang="${DEF}"`;
  const plain = a.body.replace(/```[\s\S]*?```|!\[.*|^#.*$|\]\([^)]*\)|[*>[\\]/gm, '').replace(/\s+/g, ' ').trim();
  return { title: `${a.title} | Qensus`, description: a.description || (plain.length > 155 ? plain.slice(0, 155).replace(/\s\S*$/, '') + '…' : plain), langs: d.langs, body: `
<article class="post"><header class="plain"><div class="wrap"><h1${L}>${esc(a.title)}</h1></div></header>
<div class="prose"${L}>${markdown(a.body, c)}</div></article>` };
}

function catalog(c) {
  const t = c.t.training, topics = [...new Set(courses.map(k => k.topic))];
  return { title: `${c.t.meta.trainingTitle} | Qensus`, description: courses.map(k => k.text[c.lang].title).join(', '), body: `
<section class="training catalog"><div class="wrap"><h1>${esc(t.title)}</h1>
<div class="filters" role="group" aria-label="${esc(t.filterLabel)}" hidden><button type="button" aria-pressed="true" data-filter="">${esc(t.filterAll)}</button>${topics.map(x => `<button type="button" aria-pressed="false" data-filter="${esc(x)}">${esc(x)}</button>`).join('')}</div>
<ul class="courses">${courses.map(k => courseRow(c, k, 'h2')).join('')}</ul></div>${trainingPartner(c)}</section>${contact(c)}` };
}

function course(c, k) {
  const t = c.t.training, x = k.text[c.lang];
  const facts = Object.keys(t.facts).filter(f => x[f]).map(f => `<div><dt>${esc(t.facts[f])}</dt><dd>${esc(x[f])}</dd></div>`).join('');
  const lists = ['outline', 'audience', 'prerequisites', 'dates'].filter(f => x[f]?.length).map(f => `<section><h2>${esc(t[f])}</h2><ul>${x[f].map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('');
  const others = courses.filter(o => o !== k).sort((a, b) => (b.topic === k.topic) - (a.topic === k.topic)).slice(0, 3);
  return { title: `${x.title} | Qensus`, description: x.summary, body: `
<section class="course ${esc(k.area || '')}"><div class="wrap"><a class="back" href="${c.url('training')}">${esc(t.back)}</a>
<h1>${esc(x.title)}${badge(c, k)}</h1><p class="lead">${esc(x.summary)}</p>
${facts ? `<dl>${facts}</dl>` : ''}<a class="button" href="#${c.id('contact')}">${esc(t.ask)}</a></div></section>
${x.body?.length || lists ? `<section class="detail"><div class="wrap">${paras(x.body)}<div class="lists">${lists}</div></div></section>` : ''}
${others.length ? `<section class="training"><div class="wrap"><h2>${esc(t.other)}</h2><ul class="courses">${others.map(o => courseRow(c, o, 'h3')).join('')}</ul></div></section>` : ''}
${contact(c, x.title)}` };
}

const notFound = c => ({ title: `${c.t.meta.notFoundTitle} | Qensus`, description: c.t.notFound.text, body: `<section class="course"><div class="wrap"><h1>${esc(c.t.notFound.title)}</h1><p class="lead">${esc(c.t.notFound.text)}</p><a class="button" href="${c.url()}">${esc(c.t.notFound.home)}</a></div></section>` });

const pages = [['', home], ['training', catalog], ...courses.map(k => [`training/${k.slug}`, c => course(c, k)]),
  ['news', newsIndex], ...news.map(n => [n.page, c => post(c, n)]), ...docs.map(d => [d.page, c => contentPage(c, d)])];
const frame = (c, p) => `${header(c)}\n<main id="${c.id('main')}" tabindex="-1">${p.body}\n</main>\n${footer(c)}`;

/* ---------- output ---------- */
if (PREVIEW) {
  const font = f => `data:font/woff2;base64,${readFileSync(join(ROOT, 'src/fonts', f)).toString('base64')}`;
  const css = read('src/style.css').replace(/url\("fonts\/([^"]+)"\)/g, (_, f) => `url("${font(f)}")`);
  const all = cfg.languages.flatMap(l => pages.map(([page, make]) => { const c = context(l, page), p = make(c);
    return `<div class="page" id="${pageId(l, page)}" lang="${l}" data-title="${esc(p.title)}"${l === DEF && !page ? '' : ' hidden'}>${frame(c, p)}</div>`; })).join('\n');
  rmSync(join(ROOT, 'preview'), { recursive: true, force: true });
  cpSync(join(ROOT, 'content/news/images'), join(ROOT, 'preview/news'), { recursive: true });
  cpSync(join(ROOT, 'content/photos'), join(ROOT, 'preview/photos'), { recursive: true });
  if (cfg.logo) cpSync(join(ROOT, 'src', cfg.logo), join(ROOT, 'preview', cfg.logo));
  writeFileSync(join(ROOT, 'preview/index.html'), `<!DOCTYPE html>
<html lang="${DEF}"><head><meta charset="utf-8"><title>Qensus website proposal</title>
<meta name="claude:search" content="Demo of the static, multilingual Qensus company website. Visitors attack a simulated AI agent, disturb a live signal, read about AI Security, Agentic SOC and AI Observability, browse trainings and news and switch between English and Dutch. Amber with coral, violet and cyan, and large monospace headlines.">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>
${all}
<script>${read('src/main.js')}</script><script>${read('src/preview.js')}</script></body></html>`);
  console.log(`preview/index.html: ${cfg.languages.length * pages.length} pages in one file`);
} else {
  const out = join(ROOT, 'dist');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'assets'), { recursive: true });
  cpSync(join(ROOT, 'src/fonts'), join(out, 'assets/fonts'), { recursive: true });
  cpSync(join(ROOT, 'content/news/images'), join(out, 'assets/news'), { recursive: true });
  cpSync(join(ROOT, 'content/photos'), join(out, 'assets/photos'), { recursive: true });
  if (existsSync(join(ROOT, 'public'))) cpSync(join(ROOT, 'public'), out, { recursive: true });
  if (cfg.logo) cpSync(join(ROOT, 'src', cfg.logo), join(out, 'assets', cfg.logo));
  const stamp = {};
  for (const f of ['style.css', 'main.js']) { const s = read(`src/${f}`); stamp[f] = createHash('sha256').update(s).digest('hex').slice(0, 8); writeFileSync(join(out, 'assets', f), s); }
  const abs = (l, page) => `${cfg.siteUrl}/${pathOf(l, page)}`;
  const langsOf = p => p.langs || cfg.languages;
  const doc = (c, p, index = true) => `<!DOCTYPE html>
<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title><meta name="description" content="${esc(p.description)}">
${index ? `<link rel="canonical" href="${abs(langsOf(p).includes(c.lang) ? c.lang : DEF, c.page)}">
${langsOf(p).map(l => `<link rel="alternate" hreflang="${l}" href="${abs(l, c.page)}">`).join('')}<link rel="alternate" hreflang="x-default" href="${abs(DEF, c.page)}">
<meta property="og:title" content="${esc(p.title)}"><meta property="og:description" content="${esc(p.description)}"><meta property="og:url" content="${abs(c.lang, c.page)}"><meta property="og:type" content="${p.article ? 'article' : 'website'}">${p.image ? `<meta property="og:image" content="${cfg.siteUrl}/assets/news/${p.image}">` : ''}${p.article ? `<meta property="article:published_time" content="${p.article.date}">` : ''}` : '<meta name="robots" content="noindex">'}
<meta name="theme-color" content="#000000"><link rel="icon" href="${c.asset('../favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="${c.asset('fonts/martian-mono.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${c.asset('style.css')}?v=${stamp['style.css']}"><script src="${c.asset('main.js')}?v=${stamp['main.js']}" defer></script></head>
<body>${frame(c, p)}</body></html>\n`;
  let n = 0;
  for (const l of cfg.languages) for (const [page, make] of pages) {
    const c = context(l, page), dir = join(out, pathOf(l, page));
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'index.html'), doc(c, make(c))); n++;
  }
  // The 404 page is served at any depth, so its addresses start at the site root.
  const c4 = context(DEF, '404'), root = s => s.replaceAll('"../', '"/');
  writeFileSync(join(out, '404.html'), root(doc(c4, notFound(c4), false)));
  const pageLangs = p => [...news, ...docs].find(n => n.page === p)?.langs || cfg.languages;
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${cfg.languages.flatMap(l => pages.filter(([p]) => pageLangs(p).includes(l)).map(([p]) => `<url><loc>${abs(l, p)}</loc>${pageLangs(p).map(a => `<xhtml:link rel="alternate" hreflang="${a}" href="${abs(a, p)}"/>`).join('')}</url>`)).join('\n')}
</urlset>\n`);
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${cfg.siteUrl}/sitemap.xml\n`);
  const form = cfg.contactFormEndpoint ? ' ' + new URL(cfg.contactFormEndpoint, cfg.siteUrl).origin : '';
  const csp = `default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'${form}; form-action 'self' mailto:${form}; base-uri 'none'; frame-ancestors 'none'`;
  // Old WordPress addresses. "/a/*" matches everything below /a/, otherwise the address must match exactly.
  const redirects = Object.entries(cfg.redirects || {}).map(([from, to]) => {
    if (!/^\/[\w./*-]*$/.test(from) || !/^\/[\w./-]*$/.test(to)) throw new Error(`redirects: "${from}" and "${to}" must be addresses on this site, starting with /`);
    const re = from.endsWith('*') ? '^' + from.slice(0, -1).replace(/[.]/g, '\\.') : '^' + from.replace(/\/$/, '').replace(/[.]/g, '\\.') + (from.endsWith('/') ? '/?$' : '$');
    return { re: new RegExp(re), line: `RedirectMatch 301 ${re} ${to}`, to };
  });
  const headers = { 'Content-Security-Policy': csp, 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
  // Settings for the Apache-compatible web server of the hosting.
  writeFileSync(join(out, '.htaccess'), `# Written by build.mjs. Do not edit on the server.
Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteCond %{HTTP:X-Forwarded-Proto} !=https
RewriteCond %{REQUEST_URI} !^/\\.well-known/
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
</IfModule>
${redirects.length ? `
<IfModule mod_alias.c>
${redirects.map(r => r.line).join('\n')}
</IfModule>
` : ''}
<IfModule mod_mime.c>
AddType font/woff2 .woff2
AddType image/webp .webp
AddCharset utf-8 .html .css .js .xml .txt
</IfModule>

<IfModule mod_headers.c>
${Object.entries(headers).map(([k, v]) => `Header always set ${k} "${v}"`).join('\n')}
Header set Cache-Control "no-cache"
<FilesMatch "\\.(css|js|woff2|webp|png|jpg|svg)$">
Header set Cache-Control "public, max-age=604800"
</FilesMatch>
</IfModule>
`);
  console.log(`dist/: ${n} pages, ${cfg.languages.length} languages, ${courses.length} courses, ${news.length} articles`);

  if (args.has('--serve')) {
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.pdf': 'application/pdf' };
    createServer((q, r) => {
      let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
      const moved = redirects.find(x => x.re.test(p)); if (moved) { r.writeHead(301, { Location: moved.to }).end(); return; }
      p = normalize(p);
      let f = join(out, p), code = 200;
      if (f.startsWith(out) && existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
      if (!f.startsWith(out) || !existsSync(f)) { f = join(out, '404.html'); code = 404; }
      const { 'Strict-Transport-Security': _, ...local } = headers;
      r.writeHead(code, { ...local, 'Content-Type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
    }).listen(8080, '127.0.0.1', () => console.log('http://localhost:8080'));
  }
}
