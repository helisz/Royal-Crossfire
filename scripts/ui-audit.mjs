#!/usr/bin/env node
/**
 * Royal Crossfire — headless Chrome visual-contract audit.
 *
 * Verifies the locked parchment/brass UI spec against a running preview:
 *   - only the 8 palette tokens are rendered (colours, gradients, shadows, filters)
 *   - no blurred UI shadows / backdrop filters
 *   - cross-screen typography + CTA geometry
 *   - touch HUD layout: no overlaps, no reticle occlusion, >=34px targets (0.8× combat UI), safe margins
 *
 * Usage:
 *   npm run build && npm run audit:ui
 *   UI_AUDIT_URL=http://127.0.0.1:4173/?debug=1 npm run audit:ui
 *
 * Requires a local Chrome/Chromium (CHROME_PATH overrides auto-detection).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL_BASE = process.env.UI_AUDIT_URL || 'http://127.0.0.1:4173/?debug=1';
const DEBUG_PORT = Number(process.env.UI_AUDIT_PORT || 9333);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.error('FAIL', msg);
};
const pass = (msg) => console.log('PASS', msg);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

async function waitFor(url, tries = 60, delay = 300) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await sleep(delay);
  }
  return false;
}

let previewProc = null;
let chromeProc = null;
let profileDir = null;

async function ensurePreview() {
  const probe = URL_BASE.replace(/\/?\?.*$/, '/');
  if (await waitFor(probe, 2, 200)) return;
  previewProc = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    detached: false,
  });
  if (!(await waitFor(probe))) throw new Error('Preview server did not start on ' + probe);
}

async function ensureChrome() {
  try {
    const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    if (res.ok) return;
  } catch {
    // launch
  }
  const chrome = findChrome();
  if (!chrome) throw new Error('Chrome/Chromium not found; set CHROME_PATH');
  profileDir = mkdtempSync(join(tmpdir(), 'rc-ui-audit-'));
  chromeProc = spawn(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  if (!(await waitFor(`http://127.0.0.1:${DEBUG_PORT}/json/version`, 40, 250))) {
    throw new Error('Headless Chrome did not expose CDP');
  }
}

const AUDITOR = `(() => {
  const allowed = new Set(['43,36,30','239,229,206','214,190,150','184,148,85','140,108,56','59,96,140','166,58,50','111,124,136']);
  function parseColors(str) {
    const out = [];
    if (!str) return out;
    let m;
    const re = /rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,/\\s]+([\\d.]+))?\\s*\\)/g;
    while ((m = re.exec(str))) {
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a <= 0.001) continue;
      out.push([Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))].join(','));
    }
    const hexRe = /#([0-9a-fA-F]{3,8})\\b/g;
    while ((m = hexRe.exec(str))) {
      let h = m[1];
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      if (h.length === 6) out.push([parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)].join(','));
    }
    const cs = /color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\)/g;
    while ((m = cs.exec(str))) {
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a <= 0.001) continue;
      out.push([Math.round(Number(m[1])*255), Math.round(Number(m[2])*255), Math.round(Number(m[3])*255)].join(','));
    }
    return out;
  }
  function label(el) {
    const cls = typeof el.className === 'string' ? el.className : (el.className?.baseVal || '');
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls.trim().split(/\\s+/).slice(0,2).join('.') : '');
  }
  const colorOff = new Map(), cssOff = new Map(), shadowOff = new Map(), filterOff = new Map();
  const add = (map, key, val) => {
    if (!map.has(key)) map.set(key, { count: 0, samples: [] });
    const e = map.get(key); e.count++; if (e.samples.length < 3) e.samples.push(val);
  };
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const desc = label(el) + ' "' + (el.textContent || '').trim().slice(0, 22) + '"';
    const isSvg = el instanceof SVGElement;
    for (const prop of ['color','backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor', ...(isSvg ? ['fill','stroke'] : []), 'outlineColor']) {
      const v = cs[prop];
      if (!v) continue;
      for (const c of parseColors(v)) if (!allowed.has(c)) add(colorOff, prop + ' rgb(' + c + ')', desc);
    }
    for (const c of parseColors(cs.backgroundImage)) if (!allowed.has(c)) add(cssOff, 'background-image rgb(' + c + ')', desc);
    if (cs.boxShadow && cs.boxShadow !== 'none') {
      for (const c of parseColors(cs.boxShadow)) if (!allowed.has(c)) add(cssOff, 'box-shadow color rgb(' + c + ')', desc);
      const parts = cs.boxShadow.replace(/rgba?\\([^)]*\\)/g, 'COLOR').split(/,(?![^(]*\\))/);
      for (const part of parts) {
        const nums = [...part.matchAll(/(-?[\\d.]+)px/g)].map((x) => Number(x[1]));
        if (nums.length >= 3 && nums[2] !== 0) add(shadowOff, 'box-shadow blur ' + nums[2] + 'px', desc);
      }
    }
    if (cs.textShadow && cs.textShadow !== 'none') {
      for (const c of parseColors(cs.textShadow)) if (!allowed.has(c)) add(cssOff, 'text-shadow color rgb(' + c + ')', desc);
      const parts = cs.textShadow.replace(/rgba?\\([^)]*\\)/g, 'COLOR').split(/,(?![^(]*\\))/);
      for (const part of parts) {
        const nums = [...part.matchAll(/(-?[\\d.]+)px/g)].map((x) => Number(x[1]));
        if (nums.length >= 3 && nums[2] !== 0) add(shadowOff, 'text-shadow blur ' + nums[2] + 'px', desc);
      }
    }
    if (cs.filter && cs.filter !== 'none') {
      if (/blur\\(/.test(cs.filter) || /drop-shadow\\([^)]*?\\d+(?:\\.\\d+)?px\\s+\\d+(?:\\.\\d+)?px\\s+[1-9]/.test(cs.filter)) {
        add(filterOff, cs.filter.slice(0, 60), desc);
      }
      for (const c of parseColors(cs.filter)) if (!allowed.has(c)) add(cssOff, 'filter color rgb(' + c + ')', desc);
    }
  }
  const pack = (m) => [...m.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 10).map(([k, v]) => ({ k, n: v.count, s: v.samples }));
  return JSON.stringify({ colors: pack(colorOff), css: pack(cssOff), shadows: pack(shadowOff), filters: pack(filterOff) });
})()`;

const LAYOUT = `JSON.stringify((() => {
  const out = {};
  const q = (s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
  };
  out.vp = [innerWidth, innerHeight];
  for (const [k, sel] of Object.entries({
    reload: '.touch-btn--reload', jump: '.touch-btn--jump', fire: '.touch-btn--aim', aim: '.touch-btn--fire',
    ammo: '.hud-mobile-ammo', dock: '.tdm-dock', swap: '.touch-btn--swap', health: '.hud-health',
    score: '.scoreboard-pill', classBtn: '.tdm-class-btn', pause: '.touch-pause', fullscreen: '.touch-fullscreen',
    fps: '.hud-fps-badge', hudWeapon: '.hud-weapon', minimap: '.hud-minimap', feed: '.kill-feed',
  })) out[k] = q(sel);
  const btns = [...document.querySelectorAll('.ui-layer button')].filter((b) => b.getClientRects().length).map((b) => {
    const r = b.getBoundingClientRect();
    return { cls: typeof b.className === 'string' ? b.className.slice(0, 36) : '', w: Math.round(r.width), h: Math.round(r.height) };
  });
  // Mobile combat UI defaults to 0.8× scale; physical targets must still stay >=34px.
  out.smallButtons = btns.filter((b) => b.w < 34 || b.h < 34);
  out.overlaps = [];
  const pairs = [['reload','jump'],['reload','fire'],['jump','aim'],['fire','aim'],['ammo','dock'],['ammo','swap'],['dock','swap'],['health','ammo'],['score','classBtn'],['score','pause'],['classBtn','pause'],['fullscreen','score'],['fps','fullscreen'],['fps','classBtn'],['ammo','fire'],['swap','aim'],['dock','health'],['minimap','score'],['minimap','classBtn'],['minimap','pause'],['minimap','fullscreen'],['minimap','health']];
  const inter = (a, b) => !!(a && b && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y);
  for (const [a, b] of pairs) if (inter(out[a], out[b])) out.overlaps.push(a + '×' + b);
  out.crosshairOverlap = ['reload','jump','fire','aim','ammo','dock','swap','classBtn','pause','score'].filter((k) => {
    const r = out[k];
    if (!r) return false;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    return cx >= r.x && cx <= r.right && cy >= r.y && cy <= r.bottom;
  });
  out.safe = {};
  for (const k of ['reload','jump','fire','aim','ammo','dock','swap','health','score','classBtn','pause','fullscreen','minimap']) {
    const r = out[k];
    if (r) out.safe[k] = { left: r.x, top: r.y, right: innerWidth - r.right, bottom: innerHeight - r.bottom };
  }
  return out;
})())`;

async function main() {
  await ensurePreview();
  await ensureChrome();
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('No Chrome page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    } else if (m.method) events.push(m);
  });
  await new Promise((r) => ws.addEventListener('open', r));
  const send = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  };
  const clickSel = async (sel) => {
    await evalJs(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length); el?.click(); })()`);
  };
  const audit = async (name) => {
    const data = JSON.parse(await evalJs(AUDITOR));
    for (const key of ['colors', 'css', 'shadows', 'filters']) {
      if (data[key].length > 0) {
        for (const row of data[key]) fail(`${name} ${key}: ${row.n}× ${row.k} (${row.s.join(' | ')})`);
      }
    }
    if (!['colors', 'css', 'shadows', 'filters'].some((k) => data[k].length > 0)) pass(`${name}: palette / shadows / filters clean`);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL_BASE + '&t=' + Date.now() });
  await sleep(4500);
  await audit('main');
  await clickSel('.ui-play'); await sleep(250); await audit('mode');
  await clickSel('.ui-mode-card--tdm'); await sleep(250); await audit('deploy');
  for (const team of ['blue', 'red']) {
    await clickSel('.ui-team-btn--' + team);
    const contrast = await evalJs(`(() => {
      const flag = document.querySelector('.ui-team-btn--${team} .ui-team-flag');
      const style = getComputedStyle(flag);
      return style.color === 'rgb(239, 229, 206)' && style.stroke === 'rgb(239, 229, 206)';
    })()`);
    if (!contrast) fail('Selected ' + team + ' flag is not light enough');
    else pass('Selected ' + team + ' flag uses parchment');
  }
  await clickSel('.ui-team-btn--blue');
  for (let i = 1; i <= 4; i++) {
    await clickSel('.atlas-list button:nth-child(' + i + ')');
    if (!await evalJs(`document.querySelector('.atlas-list button:nth-child(${i})')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.briefing .orders')`))
      fail('Map switch did not retain the shared layout: ' + i);
  }
  await clickSel('.atlas-list button:first-child');
  await clickSel('.rules-toggle');
  if (!await evalJs("!!document.querySelector('.orders-config.expanded .ui-step')")) fail('castle match rules unavailable');
  await clickSel('.rules-toggle');
  await clickSel('.ui-back'); await sleep(120); await clickSel('.ui-back'); await sleep(160);
  await clickSel('button[aria-label="How to play"]'); await sleep(250); await audit('help');
  await clickSel('.ui-modal-close'); await sleep(120);
  await clickSel('button[aria-label="Settings"]'); await sleep(250); await audit('settings');
  for (const [index, name] of [[2, 'graphics'], [3, 'audio']]) {
    await clickSel('.settings-tab:nth-child(' + index + ')');
    await sleep(220);
    if (!await evalJs(`document.querySelector('.settings-tab[aria-selected="true"]')?.textContent.trim().toLowerCase() === '${name}'`))
      fail('Failed to switch settings tab: ' + name);
    await audit(name);
  }
  await clickSel('.ui-modal-close'); await sleep(120);
  await clickSel('.ui-play'); await sleep(120); await clickSel('.ui-mode-card--tdm'); await sleep(180); await clickSel('.ui-deploy-cta'); await sleep(280); await audit('class');
  for (const name of ['Support', 'Recon', 'Assault']) {
    await clickSel(`.armoury-class-nav button:nth-of-type(${['Assault','Support','Recon'].indexOf(name)+1})`);
    await sleep(120);
    if (!await evalJs(`document.querySelector('.folio h2')?.textContent === '${name}'`)) fail('castle class selection: ' + name);
  }

  // The back control, class selector, hero artwork and sidearm strip remain cleanly laid out across desktop and phone sizes.
  for (const [w, h] of [[1280, 720], [844, 390], [667, 375]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1000 });
    await sleep(150);
    const ok = await evalJs(`(() => {
      const back = document.querySelector('.armoury-back')?.getBoundingClientRect();
      const nav = document.querySelector('.armoury-class-nav')?.getBoundingClientRect();
      const sidearm = document.querySelector('.loadout-sidearm .sidearm-strip')?.getBoundingClientRect();
      const heroArt = document.querySelector('.loadout-hero .loadout-weapon-art')?.getBoundingClientRect();
      if (!back || !nav || !sidearm || !heroArt) return false;
      const separate = back.bottom <= nav.top || back.top >= nav.bottom || back.right <= nav.left || back.left >= nav.right;
      return separate && nav.width > 0 && sidearm.width > 0 && heroArt.width > 0 && heroArt.height > 0 &&
        nav.left >= 0 && nav.right <= innerWidth && nav.bottom <= innerHeight &&
        sidearm.left >= 0 && sidearm.right <= innerWidth && sidearm.bottom <= innerHeight;
    })()`);
    if (!ok) fail(`Class or sidearm layout at ${w}×${h}`);
    else pass(`Class selector and sidearm fit at ${w}×${h}`);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(150);
  for (let i = 1; i <= 5; i++) {
    await clickSel('.primary-choices button:nth-child(' + i + ')');
    if (!await evalJs(`document.querySelector('.primary-choices button:nth-child(${i})')?.getAttribute('aria-pressed') === 'true'`))
      fail('Primary weapon selection failed: ' + i);
  }

  // Desktop HUD + pause + results
  await send('Page.navigate', { url: URL_BASE + '&t=' + Date.now() });
  await sleep(4300);
  await evalJs(`(async () => { const g = window.__royalCrossfire; const cfg = { ...g.matchConfig, mapId: 'de-castle', playerClass: 'assault', playerTeam: 'blue' }; await g.prepareMap('de-castle'); g.startMatch(cfg, 'new'); })()`);
  await sleep(1400);
  const force = `(() => { const g = window.__royalCrossfire; g.countdownRemaining = 0; g.phase = 'playing'; g.pauseReason = ''; g.input.setEnabled(true); g.player.alive = true; g.publishNow(); })()`;
  for (let i = 0; i < 3; i++) {
    await evalJs(`(() => { const g = window.__royalCrossfire; g.player.x = -4; g.player.z = 4; g.yaw = 0.6; g.pitch = 0.03; g.publishNow(); })()`);
    await evalJs(force);
    await sleep(120);
  }
  const bindings = await evalJs(`(() => {
    const g = window.__royalCrossfire, inp = g.input;
    const old = [inp.wasPressed, inp.wasGamepadPressed, inp.consumeWheel, g.useSkill, g.throwThrowable, g.startWeaponSwitch];
    const originalZombie = g.zombie, originalWeapons = g.ownedWeapons, originalActive = g.activeWeapon, originalSwitch = g.weaponSwitch;
    const calls = []; let key = '', pad = '';
    try {
      inp.wasPressed = k => key === k; inp.wasGamepadPressed = k => pad === k; inp.consumeWheel = () => 0;
      g.useSkill = () => calls.push('skill'); g.throwThrowable = () => calls.push('throw');
      g.startWeaponSwitch = id => calls.push(id);
      const run = (k, p) => { key = k; pad = p; calls.length = 0; g.weaponSwitch = null; g.updateWeaponState(.016); return calls.join(','); };
      const result = [run('Digit3', ''), run('Digit4', ''), run('KeyG', ''), run('', 'skill'), run('', 'throwable')];
      g.zombie = {}; g.ownedWeapons = ['pistol', 'smg', 'shotgun', 'sniper']; g.activeWeapon = 'smg';
      result.push(run('Digit3', ''), run('Digit4', ''));
      return result.join('|');
    } finally {
      [inp.wasPressed, inp.wasGamepadPressed, inp.consumeWheel, g.useSkill, g.throwThrowable, g.startWeaponSwitch] = old;
      g.zombie = originalZombie; g.ownedWeapons = originalWeapons; g.activeWeapon = originalActive; g.weaponSwitch = originalSwitch;
    }
  })()`);
  if (bindings !== 'skill||throw|skill|throw|shotgun|sniper') fail('Incorrect skill, throwable or zombie weapon bindings: ' + bindings);
  else pass('TDM skill 3, throwable G and gamepad bindings; zombie slots preserved');
  await audit('hud');
  await evalJs(`(() => { window.__royalCrossfire.pause('Paused.'); })()`); await sleep(300); await audit('pause');
  await evalJs(`(() => { const g = window.__royalCrossfire; g.phase = 'playing'; g.pauseReason = ''; g.endMatch('time'); })()`); await sleep(420); await audit('results');

  const geom = JSON.parse(await evalJs(`JSON.stringify((() => {
    const q = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { w: Math.round(r.width), h: Math.round(r.height), fs: parseFloat(cs.fontSize), ff: cs.fontFamily.split(',')[0].replace(/"/g,''), fw: cs.fontWeight }; };
    return { title: q('.ui-result-title'), cta: q('.ui-result-actions .ui-cta, .ui-cta'), btn: q('.ui-result-actions .ui-btn'), topbar: q('.scoreboard-pill') };
  })())`));
  if (!geom.title || geom.title.ff !== 'Cinzel' || geom.title.fw !== '900' || Math.abs(geom.title.fs - 48) > 1) fail('result hero title typography: ' + JSON.stringify(geom.title));
  else pass('hero title: Cinzel 900 48px');
  if (!geom.cta || geom.cta.h < 44 || geom.cta.h > 56 || geom.cta.w < 160) fail('primary CTA geometry: ' + JSON.stringify(geom.cta));
  else pass('primary CTA geometry: ' + geom.cta.w + '×' + geom.cta.h);
  if (geom.btn && (geom.btn.h < 38 || geom.btn.h > 48)) fail('secondary button height: ' + JSON.stringify(geom.btn));
  else pass('secondary button geometry ok');
  if (geom.topbar && (geom.topbar.h < 44 || geom.topbar.h > 60)) fail('topbar height: ' + JSON.stringify(geom.topbar));
  else pass('topbar height ok');

  // Touch HUD layout across landscape phone sizes
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 438, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: URL_BASE.replace('debug=1', 'debug=1&touch=1') + '&t=' + Date.now() });
  for (let i = 0; i < 60; i++) {
    if (await evalJs('Boolean(window.__royalCrossfire)')) break;
    await sleep(250);
  }
  await sleep(600);
  await evalJs(`(async () => { const g = window.__royalCrossfire; const cfg = { ...g.matchConfig, mapId: 'de-castle', playerClass: 'assault', playerTeam: 'blue' }; await g.prepareMap('de-castle'); g.startMatch(cfg, 'new'); })()`);
  await sleep(1400);
  for (const [w, h] of [[1024, 438], [667, 375], [844, 390]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
    await sleep(180);
    for (let i = 0; i < 2; i++) {
      await evalJs(`(() => { const g = window.__royalCrossfire; g.player.x = -4; g.player.z = 4; g.yaw = 0.6; g.pitch = 0.03; g.publishNow(); })()`);
      await evalJs(force);
      await sleep(110);
    }
    await audit(`castle touch ${w}×${h}`);
    const layout = JSON.parse(await evalJs(LAYOUT));
    const tag = `touch ${w}×${h}`;
    if (layout.overlaps.length) fail(`${tag} overlapping controls: ${layout.overlaps.join(', ')}`);
    else pass(`${tag}: no HUD overlaps`);
    if (layout.crosshairOverlap.length) fail(`${tag} controls occlude reticle: ${layout.crosshairOverlap.join(', ')}`);
    else pass(`${tag}: reticle clear`);
    if (layout.smallButtons.length) fail(`${tag} sub-34px buttons: ${JSON.stringify(layout.smallButtons.slice(0, 4))}`);
    else pass(`${tag}: all touch targets >= 34px (0.8× mobile combat UI)`);
    if (layout.hudWeapon) fail(`${tag} duplicated desktop weapon HUD visible`);
    if (!layout.minimap) fail(`${tag} missing top-left minimap`);
    else if (layout.minimap.x > 40 || layout.minimap.y > 40) fail(`${tag} minimap not top-left: ${JSON.stringify(layout.minimap)}`);
    if (layout.minimap && layout.feed && layout.feed.h > 0 && layout.feed.y < layout.minimap.bottom) fail(`${tag} kill feed overlaps minimap`);
    if (layout.aim && layout.aim.right > w - 8) fail(`${tag} AIM right margin too tight: ${JSON.stringify(layout.aim)}`);
    if (layout.aim && layout.aim.w < 70) fail(`${tag} AIM too small: ${layout.aim.w}`);
    if (layout.aim && layout.fire && layout.reload && layout.jump) {
      const cx = (r) => r.x + r.w / 2;
      const cy = (r) => r.y + r.h / 2;
      for (const key of ['fire', 'reload', 'jump']) {
        const b = layout[key];
        if (Math.abs(b.w - layout.aim.w * 0.625) > 2 || Math.abs(b.h - layout.aim.h * 0.625) > 2) {
          fail(`${tag} ${key} should be 0.625× AIM: ${b.w}×${b.h} vs AIM ${layout.aim.w}`);
        }
      }
      const ac = [cx(layout.aim), cy(layout.aim)];
      const jc = [cx(layout.jump), cy(layout.jump)];
      const rc = [cx(layout.reload), cy(layout.reload)];
      const fc = [cx(layout.fire), cy(layout.fire)];
      if (Math.abs(jc[0] - ac[0]) > layout.aim.w * 0.2) fail(`${tag} JUMP not centred above AIM`);
      if (jc[1] > ac[1] - layout.aim.h * 0.82) fail(`${tag} JUMP not above AIM`);
      if (!(rc[0] < ac[0] && rc[1] < ac[1])) fail(`${tag} RELOAD not upper-left of AIM`);
      if (!(fc[0] < ac[0] && fc[0] < rc[0] && fc[1] > rc[1] && fc[1] > ac[1])) fail(`${tag} FIRE not lower-left of AIM`);
      if (layout.aim.right < layout.fire.right || layout.aim.right < layout.reload.right || layout.aim.right < layout.jump.right) {
        fail(`${tag} AIM is not the rightmost button`);
      }
    }
    for (const key of ['fire', 'aim', 'reload', 'jump', 'swap', 'ammo', 'dock', 'health', 'score', 'classBtn', 'pause', 'fullscreen', 'minimap']) {
      const r = layout.safe[key];
      if (!r) { fail(`${tag} missing ${key}`); continue; }
      if (r.bottom < 8 || r.right < 8) fail(`${tag} ${key} violates bottom/right safe margin: ${JSON.stringify(r)}`);
    }
    pass(`${tag}: safe-area margins ok`);
  }
  const compact = await evalJs(`(() => {
    const fx = window.__royalCrossfire.postFX;
    return fx.composer.renderTarget1.samples === 0 && fx.colorGradePass.enabled &&
      !fx.sharpenPass.enabled && !fx.outputPass.enabled && fx.colorGradePass.uniforms.uEdgeAA.value;
  })()`);
  if (!compact) fail('Castle Low: compact render path unavailable');
  else pass('Castle Low: single illustrated output pass without MSAA');
  const errors = events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'));
  if (errors.length) fail(`page errors: ${JSON.stringify(errors.slice(0, 2)).slice(0, 300)}`);
  else pass('no console/page errors');
  ws.close();
}

try {
  await main();
} catch (err) {
  fail(String(err?.stack || err));
} finally {
  if (chromeProc) chromeProc.kill('SIGTERM');
  if (previewProc) previewProc.kill('SIGTERM');
  if (profileDir) {
    try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
if (failures.length) {
  console.error(`\nUI audit failed with ${failures.length} violation(s).`);
  process.exit(1);
}
console.log('\nUI audit passed.');
process.exit(0);
