#!/usr/bin/env node
/**
 * capture_web_style.mjs
 * Zero-dependency headless Chrome/Edge CDP visual scout for brand/motion/PPT websites.
 *
 * Captures real 1440x900 screenshots (hero + scroll-revealed mid + lower bands) and
 * extracts live computed design tokens: colors, fonts, H1/body scale ratio, corner-radius
 * profile, media mix (img/svg/video/canvas), and CSS motion/animation telemetry.
 *
 * Strictly read-only & non-invasive: never bypasses CAPTCHAs or bot challenges;
 * pages displaying a challenge are cleanly marked `blocked_skip`.
 *
 * Usage:
 *   node engine/capture_web_style.mjs --url https://linear.app/ --out ./out/linear
 *   node engine/capture_web_style.mjs --batch ./sites.json --out ./out
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH || '',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function findBrowser() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Chromium/Edge executable not found. Set CHROME_PATH if installed in a custom location.');
}

function parseArgs(argv) {
  const args = { width: 1440, height: 900, settle: 3500, timeout: 22000, scroll: true };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') args.url = argv[++i];
    else if (a === '--name') args.name = argv[++i];
    else if (a === '--batch') args.batch = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--width') args.width = Number(argv[++i]);
    else if (a === '--height') args.height = Number(argv[++i]);
    else if (a === '--settle') args.settle = Number(argv[++i]);
    else if (a === '--timeout') args.timeout = Number(argv[++i]);
    else if (a === '--no-scroll') args.scroll = false;
  }
  if (!args.out) throw new Error('Missing --out <dir>');
  if (!args.url && !args.batch) throw new Error('Provide --url <url> or --batch <sites.json>');
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP WS connect timeout')), 10000);
      this.ws.addEventListener('open', () => { clearTimeout(t); resolve(); });
      this.ws.addEventListener('error', (e) => { clearTimeout(t); reject(e.error || new Error('WS error')); });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.events.has(msg.method)) {
        for (const fn of this.events.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }
  send(method, params = {}, timeoutMs = 18000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function launchBrowser(executable) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppt-scout-'));
  const proc = spawn(executable, [
    '--headless=new',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-sync',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => reject(new Error(`Browser launch timeout. ${stderrBuf.slice(0, 300)}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s\r\n]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (${code}): ${stderrBuf.slice(0, 300)}`));
    });
  });

  const port = new URL(wsUrl).port;
  return { proc, port, userDataDir };
}

function rgbToHex(str) {
  const m = String(str).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  if (alpha < 0.08) return null;
  const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`.toUpperCase();
}

const EXTRACT_EXPR = `(() => {
  const bodyText = (document.body?.innerText || '').slice(0, 1200);
  const title = document.title || '';
  const challengeRe = /(just a moment|verify you are human|attention required! \\| cloudflare|enable javascript and cookies|access denied|checking your browser)/i;
  const isBlocked = challengeRe.test(title) || challengeRe.test(bodyText.slice(0, 400));

  const pickHex = (s) => {
    const m = String(s).match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([0-9.]+))?\\s*\\)/i);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (a < 0.1) return null;
    const h = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return ('#' + h(m[1]) + h(m[2]) + h(m[3])).toUpperCase();
  };

  const bgCounts = new Map();
  const textCounts = new Map();
  const accentCounts = new Map();
  const fontCounts = new Map();
  let sharp = 0, soft = 0, pill = 0, shadowed = 0, animated = 0, transitioned = 0;

  const docEl = document.documentElement;
  const bodyCs = getComputedStyle(document.body);
  const htmlBg = pickHex(getComputedStyle(docEl).backgroundColor);
  const bodyBg = pickHex(bodyCs.backgroundColor);

  const isNeutral = (hex) => {
    const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
    const max = Math.max(r,g,b), min = Math.min(r,g,b);
    return (max - min) < 28;
  };

  const els = Array.from(document.querySelectorAll('body, header, nav, main, section, article, footer, h1, h2, h3, p, a, button, div')).slice(0, 450);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) continue;
    const cs = getComputedStyle(el);
    const area = Math.min(r.width * r.height, 1440 * 900);
    const bg = pickHex(cs.backgroundColor);
    if (bg) bgCounts.set(bg, (bgCounts.get(bg) || 0) + area);
    const fg = pickHex(cs.color);
    if (fg) {
      textCounts.set(fg, (textCounts.get(fg) || 0) + 1);
      if (!isNeutral(fg)) accentCounts.set(fg, (accentCounts.get(fg) || 0) + 1.5);
    }
    if (bg && !isNeutral(bg) && area < 1440 * 450) {
      accentCounts.set(bg, (accentCounts.get(bg) || 0) + 3);
    }
    const ff = (cs.fontFamily || '').split(',')[0].replace(/['"]/g, '').trim();
    if (ff) fontCounts.set(ff, (fontCounts.get(ff) || 0) + 1);

    if (r.width >= 60 && r.height >= 28 && (bg || cs.borderTopWidth !== '0px')) {
      const br = parseFloat(cs.borderTopLeftRadius) || 0;
      if (br === 0) sharp++;
      else if (br >= Math.min(r.width, r.height) * 0.42) pill++;
      else soft++;
    }
    if (cs.boxShadow && cs.boxShadow !== 'none') shadowed++;
    if (cs.animationName && cs.animationName !== 'none') animated++;
    if (cs.transitionDuration && cs.transitionDuration !== '0s') transitioned++;
  }

  const h1 = document.querySelector('h1');
  const h1Cs = h1 ? getComputedStyle(h1) : null;
  const h2 = document.querySelector('h2');
  const h2Cs = h2 ? getComputedStyle(h2) : null;
  const p = document.querySelector('main p, section p, p');
  const pCs = p ? getComputedStyle(p) : null;

  const h1Size = h1Cs ? parseFloat(h1Cs.fontSize) : null;
  const bodySize = pCs ? parseFloat(pCs.fontSize) : parseFloat(bodyCs.fontSize);

  const top = (map, n) => Array.from(map.entries()).sort((a,b) => b[1]-a[1]).slice(0, n).map(([k, v]) => ({ value: k, weight: Math.round(v) }));

  const loadedFonts = Array.from(document.fonts || []).filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, '')).filter((v, i, a) => a.indexOf(v) === i).slice(0, 12);

  return {
    title,
    finalUrl: location.href,
    isBlocked,
    pageWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    scrollRatio: Number((document.documentElement.scrollHeight / 900).toFixed(2)),
    primaryBg: bodyBg || htmlBg || (top(bgCounts,1)[0]?.value ?? '#FFFFFF'),
    topBackgrounds: top(bgCounts, 6),
    topTextColors: top(textCounts, 6),
    topAccents: top(accentCounts, 6),
    topFonts: top(fontCounts, 6),
    loadedFonts,
    typography: {
      h1Text: (h1?.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 90),
      h1Font: h1Cs ? h1Cs.fontFamily.split(',')[0].replace(/['"]/g,'').trim() : null,
      h1SizePx: h1Size ? Number(h1Size.toFixed(1)) : null,
      h1Weight: h1Cs ? h1Cs.fontWeight : null,
      h1LineHeight: h1Cs ? h1Cs.lineHeight : null,
      h2SizePx: h2Cs ? Number(parseFloat(h2Cs.fontSize).toFixed(1)) : null,
      bodyFont: pCs ? pCs.fontFamily.split(',')[0].replace(/['"]/g,'').trim() : bodyCs.fontFamily.split(',')[0].replace(/['"]/g,'').trim(),
      bodySizePx: bodySize ? Number(bodySize.toFixed(1)) : null,
      h1ToBodyRatio: (h1Size && bodySize) ? Number((h1Size / bodySize).toFixed(2)) : null,
    },
    geometry: { sharpBoxes: sharp, roundedBoxes: soft, pillBoxes: pill, shadowedBoxes: shadowed },
    media: {
      images: document.querySelectorAll('img').length,
      svgs: document.querySelectorAll('svg').length,
      videos: document.querySelectorAll('video').length,
      canvases: document.querySelectorAll('canvas').length,
      sections: document.querySelectorAll('section, article').length,
    },
    motion: {
      cssAnimationsActive: animated,
      elementsWithTransition: transitioned,
      webAnimationsApiCount: (document.getAnimations ? document.getAnimations().length : 0),
    },
    heroSnippet: bodyText.replace(/\\s+/g, ' ').slice(0, 220),
  };
})()`;

async function captureSite(port, site, opts) {
  const siteDir = path.join(opts.out, site.slug);
  fs.mkdirSync(siteDir, { recursive: true });

  const targetRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const target = await targetRes.json();
  const cdp = new CDPClient(target.webSocketDebuggerUrl);
  await cdp.connect();

  const result = {
    slug: site.slug,
    label: site.label || site.slug,
    category: site.category || 'general',
    url: site.url,
    status: 'ok',
    capturedAt: new Date().toISOString(),
    screenshots: [],
  };

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Network.setExtraHTTPHeaders', {
      headers: { 'Accept-Language': 'en-US,en;q=0.9,zh-CN;q=0.8' },
    });

    let loadFired = false;
    const loadPromise = new Promise((resolve) => {
      cdp.on('Page.loadEventFired', () => { loadFired = true; resolve(); });
    });

    await cdp.send('Page.navigate', { url: site.url }, opts.timeout);
    await Promise.race([loadPromise, sleep(opts.timeout)]);
    await sleep(opts.settle);

    const evalRes = await cdp.send('Runtime.evaluate', { expression: EXTRACT_EXPR, returnByValue: true }, 15000);
    const meta = evalRes.result?.value || {};
    result.meta = meta;
    result.loadFired = loadFired;

    if (meta.isBlocked) {
      result.status = 'blocked_skip';
      fs.writeFileSync(path.join(siteDir, 'tokens.json'), JSON.stringify(result, null, 2), 'utf-8');
      return result;
    }

    const shot = async (filename) => {
      const cap = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 20000);
      const outPath = path.join(siteDir, filename);
      fs.writeFileSync(outPath, Buffer.from(cap.data, 'base64'));
      result.screenshots.push(outPath);
    };

    await shot('hero.png');

    if (opts.scroll && meta.scrollHeight && meta.scrollHeight > opts.height * 1.45) {
      const positions = [
        { name: 'mid.png', y: Math.min(Math.round(meta.scrollHeight * 0.30), 2600) },
        { name: 'lower.png', y: Math.min(Math.round(meta.scrollHeight * 0.62), 5400) },
      ];
      for (const pos of positions) {
        if (pos.y < opts.height * 0.6) continue;
        await cdp.send('Runtime.evaluate', {
          expression: `window.scrollTo({ top: ${pos.y}, behavior: 'instant' }); true;`,
        });
        await sleep(1100);
        await shot(pos.name);
      }
      await cdp.send('Runtime.evaluate', { expression: 'window.scrollTo(0, 0); true;' });
    }
  } catch (err) {
    result.status = 'error';
    result.error = String(err.message || err);
  } finally {
    cdp.close();
    try { await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } catch {}
  }

  fs.writeFileSync(path.join(siteDir, 'tokens.json'), JSON.stringify(result, null, 2), 'utf-8');
  return result;
}

async function main() {
  const opts = parseArgs(process.argv);
  fs.mkdirSync(opts.out, { recursive: true });
  const browserBin = findBrowser();
  const sites = opts.batch
    ? JSON.parse(fs.readFileSync(opts.batch, 'utf-8'))
    : [{ slug: opts.name || new URL(opts.url).hostname.replace(/[^a-z0-9]/gi, '_'), url: opts.url }];

  const { proc, port, userDataDir } = await launchBrowser(browserBin);
  const summary = [];
  try {
    for (const site of sites) {
      process.stdout.write(`[SCOUT] ${site.slug} -> ${site.url} ... `);
      const res = await captureSite(port, site, opts);
      console.log(`${res.status} (shots=${res.screenshots.length}, h=${res.meta?.scrollHeight ?? '?'}, bg=${res.meta?.primaryBg ?? '?'})`);
      summary.push({
        slug: res.slug,
        label: res.label,
        category: res.category,
        url: res.url,
        status: res.status,
        error: res.error || null,
        shots: res.screenshots.length,
        primaryBg: res.meta?.primaryBg || null,
        title: res.meta?.title || null,
        h1SizePx: res.meta?.typography?.h1SizePx || null,
        h1ToBodyRatio: res.meta?.typography?.h1ToBodyRatio || null,
        loadedFonts: res.meta?.loadedFonts?.slice(0, 4) || [],
        scrollRatio: res.meta?.scrollRatio || null,
        motion: res.meta?.motion || null,
      });
    }
  } finally {
    try { proc.kill(); } catch {}
    await sleep(400);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  const indexPath = path.join(opts.out, 'scout_index.json');
  fs.writeFileSync(indexPath, JSON.stringify(summary, null, 2), 'utf-8');
  console.log(`\nSaved index: ${indexPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
