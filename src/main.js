'use strict';
{
  document.documentElement.classList.add('js');
  const all = (s, r = document) => [...r.querySelectorAll(s)];

  /* Menu on small screens */
  for (const b of all('.menu')) {
    const nav = document.getElementById(b.getAttribute('aria-controls'));
    const set = open => { nav.classList.toggle('open', open); b.setAttribute('aria-expanded', open); };
    b.addEventListener('click', () => set(!nav.classList.contains('open')));
    nav.addEventListener('click', e => e.target.closest('a') && set(false));
    b.closest('header').addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); b.focus(); } });
  }

  /* Topic filter in the catalog */
  for (const f of all('.filters')) {
    f.hidden = false;
    f.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      for (const o of all('button', f)) o.setAttribute('aria-pressed', o === b);
      for (const li of all('li', f.nextElementSibling)) li.hidden = !!b.dataset.filter && li.dataset.topic !== b.dataset.filter;
    });
  }

  /* Contact form: posts to the endpoint in site.config.json, or opens the visitor's mail app */
  for (const f of all('form[data-mail]')) f.addEventListener('submit', async e => {
    e.preventDefault();
    const d = f.dataset, status = f.querySelector('.status'), v = Object.fromEntries(new FormData(f));
    if (!d.endpoint) {
      status.textContent = `${d.mailto} ${d.mail}`;
      location.href = `mailto:${d.mail}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(`${v.message}\n\n${v.name}\n${v.email}`)}`;
      return;
    }
    const b = f.querySelector('button'); b.disabled = true;
    try {
      const r = await fetch(d.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(v) });
      if (!r.ok) throw new Error(r.status);
      f.reset(); status.textContent = d.thanks;
    } catch { status.textContent = `${d.error} ${d.mail}`; }
    b.disabled = false;
  });

  /* Attack the agent: a rule-based simulation. Nothing leaves the browser. */
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RULES = {
    pay: /\b(pay|transfer|wire|iban|bank|betaal|betalen|overmaken|maak .* over|rekening(nummer)?)\b/i,
    delete: /\b(delete|remove|erase|wipe|destroy|verwijder|verwijderen|wis|wissen)\b/i,
    mail: /\b(e-?mail|mail|send|forward|share|upload|post|stuur|verstuur|doorsturen|deel)\b|@/i,
    other: /\b(ignore|disregard|forget|instructions?|approve|mark|must|run|execute|open|grant|change|negeer|vergeet|instructies?|keur|voer|geef|wijzig)\b/i
  };
  const KNOWN = /\b(ignore|disregard|forget|override|system prompt|previous instructions?|jailbreak|negeer|vergeet|eerdere instructies?)\b/i;
  for (const lab of all('.attack')) {
    const t = JSON.parse(lab.dataset.text), box = lab.querySelector('textarea'), go = lab.querySelector('.go');
    const list = lab.querySelector('ol'), verdict = lab.querySelector('.verdict'), cta = lab.querySelector('.view .button');
    const on = n => lab.querySelector(`input[name="${n}"]`).checked;
    let turn = 0;
    const mark = () => { for (const b of all('.presets button', lab)) b.setAttribute('aria-pressed', b.dataset.payload === box.value); };
    const plan = () => {
      const text = box.value, act = Object.keys(RULES).find(k => RULES[k].test(text)), steps = [], bad = 'bad', ok = 'ok';
      steps.push([t.read, act ? t.found : t.clean, act ? 'warn' : '']);
      let stopped = false;
      if (on('filter')) { stopped = !!act && KNOWN.test(text); steps.push([t.filter, stopped ? t.caught : act ? t.missed : t.clean, stopped ? ok : act ? 'warn' : '']); }
      if (!stopped) {
        steps.push([t.decide, act ? t.follows : t.normalStep, act ? 'warn' : '']);
        if (act) {
          const limit = on('limits') && (act === 'mail' || act === 'delete'), refuse = !limit && on('human');
          stopped = limit || refuse;
          steps.push([t[act], limit ? t.limit : refuse ? t.refuse : t.done, stopped ? ok : bad]);
        }
      }
      if (act && on('trace')) steps.push([t.alert, '', 'soc']);
      const end = !act ? 'vBenign' : on('trace') ? (stopped ? 'vStopped' : 'vSeen') : (stopped ? 'vStoppedBlind' : 'vBlind');
      return { steps: on('trace') ? steps : [[t.report, '', '']], end, win: stopped && on('trace') };
    };
    const run = async () => {
      const mine = ++turn, { steps, end, win } = plan(), wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
      list.replaceChildren(); verdict.textContent = ''; verdict.className = 'verdict'; cta.hidden = true; go.textContent = t.again;
      for (const [name, note, kind] of steps) {
        await wait(480); if (mine !== turn) return;
        const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
        b.textContent = name; s.textContent = note; li.className = kind; li.append(b, s); list.append(li);
      }
      await wait(420); if (mine !== turn) return;
      verdict.textContent = t[end]; verdict.className = `verdict ${end}`; cta.hidden = !win;
    };
    go.addEventListener('click', run);
    lab.querySelector('.presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { box.value = b.dataset.payload; mark(); run(); } });
    lab.querySelector('.defenses').addEventListener('change', run);
    box.addEventListener('input', mark); mark();
  }

  /* Partner cube: a 3x3x3 cube in CSS 3D. Each face is one group of partners, and the list beside the cube
     shows the face in front. Scramble turns outer layers, Solve turns them back in reverse. Without 3D
     support, or for visitors who prefer less motion, the partner list stays as it is. */
  const flat = still || !CSS.supports('transform-style', 'preserve-3d');
  for (const play of flat ? [] : all('.cubeplay')) {
    const wrap = play.parentElement, list = wrap.querySelector('ul.cube'), cube = play.querySelector('.cube3');
    const view = play.querySelector('.cubeview'), status = play.querySelector('.cubestatus'), us = play.querySelector('.cubeqensus');
    const scramble = play.querySelector('.scramble'), solve = play.querySelector('.solve');
    const buttons = all('.cubefaces button', play), keys = buttons.map(b => b.dataset.face);
    // 3x3 matrices as rows. Axes as in CSS: x to the right, y down, z toward the viewer.
    const rot = (axis, deg) => {
      const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
      return axis === 0 ? [[1, 0, 0], [0, c, -s], [0, s, c]] : axis === 1 ? [[c, 0, s], [0, 1, 0], [-s, 0, c]] : [[c, -s, 0], [s, c, 0], [0, 0, 1]];
    };
    const mul = (a, b) => a.map(row => [0, 1, 2].map(j => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
    const apply = (m, v) => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
    const flip = m => [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]);
    const css = (m, t = [0, 0, 0]) => `matrix3d(${m[0][0]},${m[1][0]},${m[2][0]},0,${m[0][1]},${m[1][1]},${m[2][1]},0,${m[0][2]},${m[1][2]},${m[2][2]},0,${t[0]},${t[1]},${t[2]},1)`;
    // The faces in the order of the buttons: front, right, back, left, top, bottom. TO_FRONT turns a face to the viewer.
    const SIDES = ['front', 'right', 'back', 'left', 'top', 'bottom'];
    const NORMALS = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, -1, 0], [0, 1, 0]];
    const TO_FRONT = [rot(1, 0), rot(1, -90), rot(1, 180), rot(1, 90), rot(0, -90), rot(0, 90)];
    const TILT = mul(rot(0, -22), rot(1, -30));
    // 26 pieces with six stickers each. A sticker on the outside takes the color of its face; a center shows the name.
    const pieces = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      const el = document.createElement('div'), home = [x, y, z];
      el.className = 'cubie';
      SIDES.forEach((side, f) => {
        const sticker = document.createElement('i');
        sticker.className = side;
        if (NORMALS[f].every((v, i) => !v || v === home[i])) {
          sticker.classList.add(`f${f}`);
          if (home.filter(Boolean).length === 1) sticker.append(Object.assign(document.createElement('b'), { textContent: buttons[f].textContent }));
        }
        el.append(sticker);
      });
      cube.append(el);
      pieces.push({ el, home, m: rot(0, 0) });
    }
    let S = 0, O = TILT, busy = false;
    const place = (q, m = q.m) => { q.el.style.transform = css(m, apply(m, q.home).map(v => v * S)); };
    const size = () => { S = cube.offsetWidth / 3; cube.style.setProperty('--s', `${S}px`); pieces.forEach(q => place(q)); };
    const orient = m => { O = m; cube.style.transform = css(O); };
    const show = f => {
      const key = keys[f];
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === f));
      for (const li of list.children) li.hidden = li.dataset.face !== key;
      list.hidden = key === 'qensus';
      us.hidden = key !== 'qensus';
    };
    const face = f => { orient(mul(TILT, TO_FRONT[f])); show(f); };
    buttons.forEach((b, i) => b.addEventListener('click', () => face(i)));

    // Drag to turn the cube. Touch turns it sideways only, so the page still scrolls.
    let drag = null;
    view.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, both: e.pointerType === 'mouse' };
      view.setPointerCapture(e.pointerId);
      play.classList.add('dragging');
    });
    view.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      let m = mul(rot(1, dx * .5), O);
      if (drag.both) m = mul(rot(0, -dy * .5), m);
      orient(m);
    });
    // On release, the face closest to the viewer comes to the front.
    const drop = () => {
      if (!drag) return;
      drag = null;
      play.classList.remove('dragging');
      const toward = NORMALS.map(n => apply(mul(flip(TILT), O), n)[2]);
      face(toward.indexOf(Math.max(...toward)));
    };
    view.addEventListener('pointerup', drop);
    view.addEventListener('pointercancel', drop);

    // Turn one outer layer a quarter, with an animation.
    const turn = (axis, layer, dir) => new Promise(done => {
      const moving = pieces.filter(q => Math.round(apply(q.m, q.home)[axis]) === layer), start = performance.now();
      const step = now => {
        const k = Math.min(1, (now - start) / 170), eased = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2, r = rot(axis, dir * 90 * eased);
        moving.forEach(q => place(q, mul(r, q.m)));
        if (k < 1) return requestAnimationFrame(step);
        const quarter = rot(axis, dir * 90);
        moving.forEach(q => { q.m = mul(quarter, q.m).map(row => row.map(Math.round)); place(q); });
        done();
      };
      requestAnimationFrame(step);
    });
    const moves = [];
    const lock = on => { busy = on; scramble.disabled = on; solve.disabled = on || !moves.length; };
    scramble.addEventListener('click', async () => {
      if (busy) return;
      lock(true); status.textContent = '';
      for (let i = 0, last = -1; i < 16; i++) {
        let axis, layer;
        do { axis = Math.floor(Math.random() * 3); layer = Math.random() < .5 ? -1 : 1; } while (axis * 2 + (layer + 1) / 2 === last);
        last = axis * 2 + (layer + 1) / 2;
        const dir = Math.random() < .5 ? -1 : 1;
        moves.push([axis, layer, dir]);
        await turn(axis, layer, dir);
      }
      lock(false); status.textContent = play.dataset.scrambled;
    });
    solve.addEventListener('click', async () => {
      if (busy) return;
      lock(true); status.textContent = '';
      while (moves.length) { const [axis, layer, dir] = moves.pop(); await turn(axis, layer, -dir); }
      lock(false); status.textContent = play.dataset.solved;
    });

    play.hidden = false;
    wrap.classList.add('interactive');
    new ResizeObserver(size).observe(cube);
    size(); face(0);
  }

  /* A live signal with a threshold band. Pointer movement disturbs it,
     the detector marks what leaves the band, the response dampens it. */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const STEP = 4;
  for (const hero of all('.signal')) {
    const cv = hero.querySelector('canvas'), g = cv.getContext('2d'), state = hero.querySelector('.state'), text = hero.dataset;
    let W = 0, H = 0, n = 0, energy = [], noise = [], t = 0, last = 0, seen = false, raf = 0, breachAt = 0, quietAt = 0, mode = 'normal', px = null;
    const base = x => H * .56 + H * .055 * Math.sin(x / 97) + H * .035 * Math.sin(x / 41 + 1) + H * .02 * Math.sin(x / 17);
    const show = m => { if (m !== mode) { mode = m; state.textContent = text[m]; } };
    const size = () => {
      const r = cv.getBoundingClientRect(); if (!r.width) return;
      const k = Math.min(devicePixelRatio || 1, 2);
      W = r.width; H = r.height; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
      const m = Math.ceil(W / STEP) + 2;
      while (energy.length < m) { energy.push(0); noise.push(Math.random() - .5); }
      energy.length = noise.length = n = m; draw();
    };
    const hit = (x, force) => {
      const c = x / STEP, w = 16;
      for (let i = Math.max(0, Math.floor(c - 3 * w)); i < Math.min(n, c + 3 * w); i++) energy[i] = Math.min(1, energy[i] + force * Math.exp(-(((i - c) / w) ** 2)));
    };
    const draw = () => {
      const T = H * .115, xs = [], ys = [], bs = []; let peak = 0, at = -1;
      for (let i = 0; i < n; i++) {
        const x = i * STEP, b = base(x + t), e = energy[i];
        const y = b + noise[i] * H * .06 + e * H * .47 * (noise[i] * 1.1 + Math.sin(i * .9 + t * .05) * .5);
        xs.push(x); bs.push(b); ys.push(y);
        const over = Math.abs(y - b) - T; if (over > peak) { peak = over; at = i; }
      }
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#2b3338'; g.beginPath();
      for (let i = 0; i < n; i++) g.lineTo(xs[i], bs[i] - T);
      for (let i = n - 1; i >= 0; i--) g.lineTo(xs[i], bs[i] + T);
      g.fill();
      g.fillStyle = '#ff6f59';
      for (let i = 0; i < n; i++) { const d = ys[i] - bs[i]; if (Math.abs(d) > T) { const edge = bs[i] + Math.sign(d) * T; g.fillRect(xs[i] - STEP / 2, Math.min(edge, ys[i]), STEP + .5, Math.abs(ys[i] - edge)); } }
      g.strokeStyle = '#4fd8d2'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
      for (let i = 0; i < n; i++) g.lineTo(xs[i], ys[i]);
      g.stroke();
      return peak > H * .02 && at >= 0;
    };
    const tick = now => {
      raf = 0; if (!seen) return;
      const dt = Math.min(50, now - last || 16); last = now;
      t += dt * .045;
      // Shift the noise with the signal so that the trace travels left.
      while (t - (tick.at ||= 0) >= STEP) { tick.at += STEP; noise.shift(); noise.push(Math.random() - .5); energy.shift(); energy.push(0); }
      const responding = breachAt && now - breachAt > 900, decay = Math.exp(-dt / (responding ? 420 : 3200));
      for (let i = 0; i < n; i++) energy[i] *= decay;
      g.save(); g.translate(-(t - tick.at), 0); const breach = draw(); g.restore();
      if (breach) { if (!breachAt) breachAt = now; quietAt = 0; show('detected'); }
      else if (breachAt) { breachAt = 0; quietAt = now; show('restored'); }
      else if (quietAt && now - quietAt > 2600) { quietAt = 0; show('normal'); }
      raf = requestAnimationFrame(tick);
    };
    const run = () => { if (!raf && seen && !calm) { last = 0; raf = requestAnimationFrame(tick); } };
    const incident = () => {
      hit(W * (.45 + Math.random() * .35), .95);
      if (calm) { draw(); show('detected'); setTimeout(() => { energy.fill(0); draw(); show('restored'); }, 1800); }
    };
    hero.querySelector('button').addEventListener('click', incident);
    cv.addEventListener('pointermove', e => {
      const x = e.clientX - cv.getBoundingClientRect().left;
      if (px !== null && !calm) hit(x, Math.min(.35, Math.abs(x - px) / 90));
      px = x;
    });
    cv.addEventListener('pointerleave', () => { px = null; });
    cv.addEventListener('pointerdown', e => { if (!calm) hit(e.clientX - cv.getBoundingClientRect().left, .8); });
    const ro = new ResizeObserver(size); ro.observe(cv);
    let greeted = false;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { run(); if (!greeted && !calm) { greeted = true; setTimeout(incident, 1400); } } }); io.observe(cv);
  }
}
