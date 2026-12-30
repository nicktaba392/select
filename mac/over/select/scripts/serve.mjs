/*
 * Select's server (PLAN.md §5.5): one address for every family, with nothing but Node.
 *
 *   node scripts/serve.mjs            http://localhost:9500/   where your data lives (from Phase 2)
 *   node scripts/serve.mjs 8500       http://localhost:8500/   where changes are looked at
 *
 * It serves Select itself at /, and each family's build at its own path (shell/registry.mjs):
 * /body/, /mind/, /work/, /network/, /finance/, /tool/.
 * It also carries:
 *   - Finance's API and hub at /api/ (its own scripts/api.mjs and hub.mjs), with a hub of its own
 *     (%LOCALAPPDATA%\Select V4\finance), brought over from Finance Select's on the day you move
 *     (Moving in's button; Finance's own hub is read, never written), and Finance's phone side on
 *     the port two above, while you have it on in Finance's Settings, as Finance's own server does;
 *   - Tool's music at /tool/music/, and the background sounds at /sounds/, read from their folders with byte
 *     ranges, never copied;
 *   - Spiritual Select's library at /spiritual/data/ and /spiritual/pictures/, from Select's own
 *     files (%LOCALAPPDATA%\Select V4\spiritual on 9500, Select V4\<port>\spiritual on another port,
 *     SELECT_SPIRITUAL in V2.exe), and its state, check and bringing-in at /spiritual/library, all
 *     answered by the family's own scripts/http.mjs (v2/spiritual/PLAN.md, Phase 2);
 *   - into every app's page, a small script (shell/in-select.js) that lets the app step aside
 *     inside Select: its name and theme button hidden, its title and place told to the bar,
 *     Select's keys passed up, and no service worker of its own (one at Select's root, §5.6).
 *
 * On 9500 it also listens on your private network (the address for the phone is printed); on any
 * other port, on this computer only. A copy of itself left running on the same port is stopped
 * first. Nothing is fetched from anywhere, but for Book Select's lookups while you add a book
 * (scripts/lib/books.mjs: Open Library, and the page a link you paste names), and Course Select's
 * reading of a YouTube playlist or video by its link (scripts/lib/courses.mjs).
 */
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { homedir, hostname, networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appAt, APPS, FAMILIES, logoOf } from '../shell/registry.mjs';
import { OWN_COLOUR, saysAt, wears } from '../kit/look/apps.mjs';
import { dressScript, GHOSTS } from '../kit/look/dress.mjs';
import { lookSheet } from '../kit/look/sheet.mjs';
import { logoFile, ownIconFile } from './lib/logos.mjs';
import { hubAt, hubDir, hubExists } from './lib/hub.mjs';
import { keptPictures, postFiles } from './lib/postfiles.mjs';
import { rootCert, serverCert, stillGood } from './lib/cert.mjs';
import { booksApi } from './lib/books.mjs';
import { coursesApi } from './lib/courses.mjs';
import { foodApi } from './lib/food.mjs';

const SELECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] ?? process.env.PORT ?? 9500);
const REAL = 9500;
/* Select as an app of its own (Select App, V1): your real Select, on its own port, never a rehearsal */
const APP = !!process.env.SELECT_APP;
/* the families' own addresses and their previews: Select never takes one */
const THEIRS = new Set([
  9233, 8233, 9253, 8253, 9293, 8293, 9333, 9335, 8333, 8334, 9373, 8373, 9173, 9453, 8453,
]);
if (!Number.isInteger(port) || port < 1024 || THEIRS.has(port)) {
  console.error(`Select does not run on ${process.argv[2]}: that is a family's own address.`);
  process.exit(1);
}
const VERSION = '0.1.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/* ------------------------------------------------------------------ where things are */

const SHELL = join(SELECT, 'shell', 'dist');
const MUSIC = join(SELECT, 'families', 'tool', 'media', 'music');
/* the recordings of Select's background sound (v3/next/PLAN.md Phase 35) */
const SOUNDS = join(SELECT, 'material', 'sounds');
const MOUNTS = FAMILIES.map((f) => ({ family: f, at: f.mount, root: resolve(SELECT, f.dist) }));
const IN_SELECT = join(SELECT, 'shell', 'in-select.js');

/* ------------------------------------------------------------------ Finance's API and hub */

const local = process.env.LOCALAPPDATA ?? join(process.env.HOME ?? SELECT, '.local', 'share');
const hubFolder =
  process.env.SELECT_FINANCE_HUB ??
  (port === REAL
    ? join(local, 'Select V4', 'finance')
    : join(local, 'Select V4', String(port), 'finance'));
const financeScripts = join(SELECT, 'families', 'finance', 'scripts');
let finance = null;
async function financeApi() {
  if (finance) return finance;
  mkdirSync(hubFolder, { recursive: true });
  const api = await import(pathToFileURL(join(financeScripts, 'api.mjs')).href);
  const hubs = await import(pathToFileURL(join(financeScripts, 'hub.mjs')).href);
  finance = { api, hub: hubs.openHub(hubFolder) };
  return finance;
}

const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/* ------------------------------------------------------------------ Spiritual Select's library */

/* its books and pictures in Select's own files, a folder per address as Finance's hub has
   (v2/spiritual/PLAN.md, Phase 2); answered by the family's own scripts, when they are here */
const spiritualFolder =
  process.env.SELECT_SPIRITUAL ??
  (port === REAL
    ? join(local, 'Select V4', 'spiritual')
    : join(local, 'Select V4', String(port), 'spiritual'));
let spiritual = null;
try {
  const { spiritualApi } = await import(
    pathToFileURL(join(SELECT, 'families', 'spiritual', 'scripts', 'http.mjs')).href
  );
  spiritual = spiritualApi({ library: spiritualFolder, prefix: '/spiritual/' });
} catch (e) {
  console.warn(`  Spiritual Select's library is not served here: ${e.message}`);
}

/* Finance Select's own hub, at its own address: only read here, and copied over when you say. */
const oldHubFolder = process.env.SELECT_OLD_FINANCE_HUB ?? join(local, 'Finance Select V4');
const HUB_FILES = ['books.json', 'devices.json', 'prefs.json', 'settings.json'];

/** What a hub folder holds: the books' records by table, the paired phones, its settings. */
function hubSummary(dir) {
  const read = (f, fallback) => {
    try {
      return JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch {
      return fallback;
    }
  };
  const books = read('books.json', null);
  const tables = books && books.tables && typeof books.tables === 'object' ? books.tables : {};
  const devices = read('devices.json', []);
  const settings = read('settings.json', {});
  return {
    dir,
    there: HUB_FILES.some((f) => existsSync(join(dir, f))),
    records: Object.fromEntries(
      Object.entries(tables).map(([t, rows]) => [
        t,
        rows && typeof rows === 'object' ? Object.keys(rows).length : 0,
      ]),
    ),
    phones: Array.isArray(devices) ? devices.length : 0,
    sync: settings?.sync === true,
    folder: typeof settings?.folder === 'string' ? settings.folder : '',
  };
}

const held = (summary) => Object.values(summary.records).reduce((n, x) => n + x, 0);

/* Moving in by itself: the newest folder of backups (Take the backups.bat makes one a day, in
   OneDrive › Select V4 move), read for Select's own page on this computer only; and what the page
   brought in, written beside them. */
const MOVE_ROOT =
  process.env.SELECT_MOVE_FOLDER ??
  join(process.env.USERPROFILE ?? process.env.HOME ?? SELECT, 'OneDrive', 'Select V4 move');

function newestMove() {
  if (!existsSync(MOVE_ROOT)) return null;
  const days = readdirSync(MOVE_ROOT)
    .filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n) && statSync(join(MOVE_ROOT, n)).isDirectory())
    .sort();
  return days.length ? join(MOVE_ROOT, days.at(-1)) : null;
}

/**
 * Finance Select's hub brought over: its files copied into Select's, Finance's own left exactly as
 * it was. Refused while Select's hub holds records of its own, unless asked again on purpose. Away
 * from 9500 it is a rehearsal: the copy writes nothing into your backup folder and opens no phone
 * side, so the folder's choice and the phone's switch are left out of it.
 */
function bringHub(again) {
  const old = hubSummary(oldHubFolder);
  if (!old.there) return [404, { error: `Finance Select keeps no hub at ${oldHubFolder}.` }];
  if (held(hubSummary(hubFolder)) && !again)
    return [409, { error: 'Select’s hub already holds records of its own.' }];
  mkdirSync(hubFolder, { recursive: true });
  for (const f of HUB_FILES) {
    const from = join(oldHubFolder, f);
    if (!existsSync(from)) continue;
    let text = readFileSync(from, 'utf8');
    if (f === 'settings.json' && port !== REAL && !APP) {
      const settings = JSON.parse(text);
      text = JSON.stringify({ ...settings, sync: false, folder: '' });
    }
    const to = join(hubFolder, f);
    writeFileSync(`${to}.${process.pid}.tmp`, text);
    renameSync(`${to}.${process.pid}.tmp`, to);
  }
  /* the API opens the hub again from its new files; the phone side follows its switch */
  finance = null;
  void financeApi().then(({ hub }) => listenAtHome(hub.settings.sync));
  return [200, { old, here: hubSummary(hubFolder) }];
}

function bodyOf(req, limit = 256 * 1024 * 1024) {
  return new Promise((ok, fail) => {
    const parts = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        fail(new Error('too large'));
        req.destroy();
      } else parts.push(c);
    });
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8')));
    req.on('error', fail);
  });
}

/** Finance's own requests (its api.mjs answers them): this computer's, or a paired phone's. */
async function api(req, res, url, lan = false) {
  try {
    const { api: a, hub } = await financeApi();
    const r = await a.answer(
      hub,
      {
        method: req.method ?? 'GET',
        path: url.pathname,
        query: url.searchParams,
        lan,
        local: !lan && LOCAL.has(req.socket.remoteAddress ?? ''),
        host: req.headers.host,
        origin: req.headers.origin,
        mark: req.headers[a.MARK],
        token: String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''),
        body: () => bodyOf(req),
      },
      { port, lanPort, listen: listenAtHome, version: `select-${VERSION}` },
    );
    res.writeHead(r.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(r.text ?? JSON.stringify(r.json));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: String(e?.message ?? e) }));
  }
}

/* ------------------------------------------------------------------ Finance's phone side */

/*
 * As Finance's own server keeps it (its scripts/serve.mjs): only while the phone's side is on in
 * Finance's Settings does Select also listen on your own network, two ports above its own (9502),
 * where a phone paired with the code shown on the computer loads Finance and exchanges records with
 * the hub. Off means off: the phone's open connections are closed too.
 */
const lanPort = port + 2;
const FINANCE_DIST = resolve(SELECT, FAMILIES.find((f) => f.id === 'finance').dist);
let home = null;

function phoneFiles(req, res, url) {
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(FINANCE_DIST, path));
  if (!file.startsWith(FINANCE_DIST + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    res.writeHead(301, { Location: `${url.pathname}/` }).end();
    return;
  }
  if (!existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  send(res, file, req);
}

function listenAtHome(on) {
  if (on && !home) {
    home = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname.startsWith('/api/')) void api(req, res, url, true);
      else phoneFiles(req, res, url);
    });
    home.on('error', (e) => {
      console.error(`Finance's phone side could not listen on port ${lanPort}: ${e.message}`);
      home = null;
    });
    /* (a test can keep it on this computer: SELECT_LAN_HOST=127.0.0.1) */
    home.listen(lanPort, process.env.SELECT_LAN_HOST ?? '0.0.0.0', () => {
      for (const a of homeAddresses())
        console.log(`  Finance on your phone: http://${a}:${lanPort}/`);
    });
  } else if (!on && home) {
    home.close();
    home.closeAllConnections();
    home = null;
    console.log('  Finance’s phone side is off.');
  }
}

/* ------------------------------------------------------------------ the pages' own guard (V2 Phase 20) */

/*
 * A strict content policy for every page Select serves: nothing loaded from anywhere but Select's
 * own address, but for what an app shows by its nature (Trainer Select's YouTube videos and their
 * pictures); no plug-ins; no page of Select's framed by another site. SELECT_CSP=report sends it
 * as a report only (for a check that lists what it would refuse), SELECT_CSP=off not at all.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  /* YouTube's pictures read, not only shown: Course Select keeps each course's face once it has it
     (v2/courses/PLAN.md Phase 2) */
  "connect-src 'self' https://i.ytimg.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');
const CSP_MODE = process.env.SELECT_CSP ?? 'on';
/** The guard's headers, for a page (an HTML file). */
function guard(file) {
  if (!/\.html?$/i.test(file) || CSP_MODE === 'off') return {};
  return {
    [CSP_MODE === 'report' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy']:
      CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
}

/* ------------------------------------------------------------------ files */

/**
 * A file the browser may keep (25 December 2026). Until then nothing was: every app's code came whole and was
 * made ready afresh each time it opened, even a minute after. A build's own files carry a fingerprint of what
 * they hold in their name (assets/index-DZkHEnOa.js), so what is kept under one can never be old; anything
 * else is asked about each time, and answered "the same" in a word where it is.
 */
const FINGERPRINTED = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.\w+$/;
const tags = new Map();
/** What a file holds, in a word: made once for each time it is written. */
function tagOf(file, st) {
  const was = tags.get(file);
  if (was && was.at === st.mtimeMs && was.size === st.size) return was.tag;
  const tag =
    st.size > 4e6
      ? `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`
      : `"${createHash('sha1').update(readFileSync(file)).digest('base64url').slice(0, 20)}"`;
  tags.set(file, { at: st.mtimeMs, size: st.size, tag });
  return tag;
}
/** Whether what the browser holds is what it would be sent: told so, and nothing is sent. */
function same(req, res, tag, headers) {
  if (req.headers['if-none-match'] !== tag) return false;
  res.writeHead(304, headers).end();
  return true;
}

function send(res, file, req, extra = {}) {
  const st = statSync(file);
  const { size } = st;
  const tag = FINGERPRINTED.test(file) ? '' : tagOf(file, st);
  const keep = tag
    ? { 'Cache-Control': 'no-cache', ETag: tag }
    : { 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (tag && same(req, res, tag, { ...keep, ...guard(file), ...extra })) return;
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': size,
    ...keep,
    ...guard(file),
    ...extra,
  });
  if (req.method === 'HEAD') return void res.end();
  createReadStream(file).pipe(res);
}

/** Tool's music and Select's background sounds, with byte ranges so a player can seek (as Tool's own server does). */
function sound(req, res, root, rel) {
  const file = normalize(join(root, rel));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  const size = statSync(file).size;
  const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return void res.end();
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(size),
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return void res.end();
  createReadStream(file).pipe(res);
}

/** An app's own icons (the tab's, a pinned tab's, a phone's home screen's): its logo stands in. */
const ICON_LINK =
  /<link\b[^>]*\brel=["'](?:shortcut icon|icon|alternate icon|mask-icon|apple-touch-icon)["'][^>]*>\s*/gi;

/** An app's page, with Select's step-aside script before anything of its own runs. */
function appPage(res, file, path, req) {
  const app = appAt(path);
  let html = readFileSync(file, 'utf8');
  if (app) {
    const mount = FAMILIES.find((f) => f.id === app.family).mount;
    const pages = APPS.filter((a) => a.family === app.family && !a.group).map((a) => [
      (mount + a.page).replace(/[^/]*$/, ''),
      a.id,
    ]);
    const said = JSON.stringify({
      id: app.id,
      family: app.family,
      hide: app.hide ?? [],
      children: app.children ?? {},
      pages,
      /* its own menus, hidden inside Select, and where its pages are read from (V2 Phase 10) */
      menu: app.menu ?? null,
      /* Select's type inside Select (V2 Phase 16), and its colours for Tool's apps (Phase 18); the
         six timers keep their type and colours, within the floor */
      look: app.look ?? null,
      /* the colour its family wears when each family is given its own (kit/look) */
      colour: OWN_COLOUR[app.family] ?? null,
      /* where its first page says where you stand (shell/src/says.ts) */
      says: saysAt(app.id),
      /* it fills in part by part: waited for a little longer (shell/in-select.js, drawn) */
      fills: app.fills ?? false,
    }).replace(/</g, '\\u003c');
    /* its icon is its logo from the one place, whatever icon its own build names */
    html = html.replace(ICON_LINK, '');
    /* dressed before it is seen: the look, and this app's own names in it (kit/look/apps.mjs) */
    const tag = `<link rel="icon" type="image/svg+xml" href="${logoOf(app.id)}"><link rel="stylesheet" href="/look.css"><style data-select="wears">${wears(app.id)}</style><script>window.__select=${said};</script><script src="/dress.js"></script><script src="/in-select.js"></script>`;
    /* after the page's charset, before anything of its own */
    const at = /<meta\s+charset[^>]*>/i.test(html) ? /<meta\s+charset[^>]*>/i : /<head[^>]*>/i;
    html = at.test(html) ? html.replace(at, (h) => h + tag) : tag + html;
  }
  const body = Buffer.from(html, 'utf8');
  const tag = `"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
  if (same(req, res, tag, { 'Cache-Control': 'no-cache', ETag: tag, ...guard(file) })) return;
  res.writeHead(200, {
    'Content-Type': TYPES['.html'],
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
    ETag: tag,
    ...guard(file),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function files(req, res, url) {
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path === '/in-select.js') return send(res, IN_SELECT, req);
  /* the look every page is dressed in (kit/look), and what gives its boxes their tones and its heads their logos */
  if (path === '/look.css' || path === '/dress.js') {
    const body = path === '/look.css' ? lookSheet() : dressScript();
    const tag = `"${createHash('sha1').update(body).digest('base64url').slice(0, 20)}"`;
    if (same(req, res, tag, { 'Cache-Control': 'no-cache', ETag: tag })) return;
    res.writeHead(200, {
      'Content-Type': TYPES[path.slice(path.lastIndexOf('.'))],
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      ETag: tag,
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }
  /* an empty page as it will be, with things in it (kit/look/ghost.js) */
  if (/^\/ghosts\/(black|white)\/[a-z0-9-]+\.webp$/.test(path)) {
    const file = join(GHOSTS, path.slice('/ghosts/'.length));
    if (existsSync(file)) return send(res, file, req);
    return void res.writeHead(404).end();
  }
  /* every app's logo, from the one place (logos/README.md); an app's own icon file is its logo */
  if (path.startsWith('/logos/')) {
    const file = logoFile(path.slice('/logos/'.length));
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    return send(res, file, req);
  }
  const own = ownIconFile(path);
  if (own) return send(res, own, req);

  const mount = MOUNTS.find((m) => path === m.at.slice(0, -1) || path.startsWith(m.at));
  if (path === '/tool/music' || path.startsWith('/tool/music/'))
    return sound(req, res, MUSIC, path.slice('/tool/music/'.length));
  if (path.startsWith('/sounds/')) return sound(req, res, SOUNDS, path.slice('/sounds/'.length));
  /* the families' own service workers are not served at Select's address (§5.6) */
  if (mount && /(^|\/)(sw|service-worker)\.js$/.test(path)) {
    res
      .writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end('Not here inside Select');
    return;
  }
  if (mount && path === mount.at.slice(0, -1)) {
    res.writeHead(301, { Location: mount.at + url.search }).end();
    return;
  }
  let root = mount ? mount.root : SHELL;
  let rel = mount ? path.slice(mount.at.length) : path.slice(1);
  /* a family whose own build hands Select nothing: its select.js is Select's own (registry) */
  if (mount?.family.contract && (rel === 'select.js' || rel.startsWith('select/')))
    root = resolve(SELECT, mount.family.contract);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(root, rel));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    res.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end();
    return;
  }
  if (!existsSync(file)) {
    if (!mount && !existsSync(join(SHELL, 'index.html'))) {
      res
        .writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('Select is not built yet: npm run build:shell');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  if (mount && extname(file).toLowerCase() === '.html') return appPage(res, file, path, req);
  send(res, file, req);
}

/* ------------------------------------------------------------------ itself */

const started = new Date().toISOString();
/** Whether this is Select App's own server (V1's or V2's main process starts it so). */
const IN_APP = process.env.SELECT_APP === '1';
/* the guide (guide/build-guide.mjs), beside Select: /guide.pdf, linked from About and Settings */
const GUIDE = join(SELECT, 'Select Guide.pdf');
/* what is new in V4, a page of its own with its pictures (v4/tools/news4.mjs): /new/, linked from the welcome, About and Search */
const NEW = join(SELECT, 'v4', 'pictures', 'new');
function own(req, res, url) {
  if (url.pathname === '/new' || url.pathname.startsWith('/new/')) {
    if (url.pathname === '/new') {
      res.writeHead(302, { Location: './new/' }).end();
      return true;
    }
    const name = decodeURIComponent(url.pathname.slice(5)) || 'index.html';
    const file = join(NEW, name);
    if (/^[\w-]+\.(html|webp|svg)$/.test(name) && existsSync(file)) send(res, file, req);
    else
      res
        .writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('What is new is not here.');
    return true;
  }
  if (url.pathname === '/guide.pdf') {
    if (existsSync(GUIDE))
      send(res, GUIDE, req, { 'Content-Disposition': 'inline; filename="Select Guide.pdf"' });
    else
      res
        .writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('The guide is not here.');
    return true;
  }
  if (url.pathname === '/__select') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    const apps = APPS.filter((a) => !APPS.find((p) => p.id === a.parent)?.group).length;
    res.end(
      JSON.stringify({
        select: true,
        version: VERSION,
        pid: process.pid,
        started,
        port,
        apps,
        /* the server of Select App (V1 or V2), which only that app may stop */
        app: IN_APP,
        /* and which Select App: where it keeps its things, as a mark (one installed, one carried on a stick) */
        ...(process.env.SELECT_PLACE ? { place: process.env.SELECT_PLACE } : {}),
      }),
    );
    return true;
  }
  if (
    url.pathname === '/__select/stop' &&
    req.method === 'POST' &&
    LOCAL.has(req.socket.remoteAddress ?? '')
  ) {
    /* Select App's own server is stopped by the app alone (a test or a dev Select on its port
       once stopped an open V2's, 8 October 2026) */
    if (IN_APP && req.headers['x-select-app'] !== '1') {
      res.writeHead(409).end('Select App is open on this port: not stopped');
      return true;
    }
    res.writeHead(200).end('stopping');
    setTimeout(() => process.exit(0), 50);
    return true;
  }
  /* Moving in: Finance's hub, as it is at its own address and here; and brought over (this
     computer only, and only from Select's own page: the header is one no other page may send) */
  /* the phone's books in the hub, read whole by Select's own page on this computer (V2 Phase 8: they
     become tables in the one database; the pairing stays the server's) */
  if (url.pathname === '/__select/finance-hub/books' && LOCAL.has(req.socket.remoteAddress ?? '')) {
    let books = { tables: {} };
    try {
      books = JSON.parse(readFileSync(join(hubFolder, 'books.json'), 'utf8'));
    } catch {
      /* no books yet */
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({ tables: books && typeof books.tables === 'object' ? books.tables : {} }),
    );
    return true;
  }
  if (url.pathname === '/__select/finance-hub' && LOCAL.has(req.socket.remoteAddress ?? '')) {
    const json = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET')
      json(200, {
        old: hubSummary(oldHubFolder),
        here: hubSummary(hubFolder),
        rehearsal: port !== REAL && !APP,
      });
    else if (req.method === 'POST' && req.headers['x-select'] === 'move')
      json(...bringHub(url.searchParams.has('again')));
    else json(405, { error: 'Not so.' });
    return true;
  }
  /* Moving in by itself: the newest day's backup files, and the report of what came in */
  if (url.pathname.startsWith('/__select/move-') && LOCAL.has(req.socket.remoteAddress ?? '')) {
    const json = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(body));
    };
    const folder = newestMove();
    if (url.pathname === '/__select/move-files' && req.method === 'GET') {
      /* ?peek: is there anything to bring? Nothing is an answer, not a fault */
      if (!folder && url.searchParams.has('peek'))
        return (json(200, { folder: null, day: null, names: [] }), true);
      if (!folder) return (json(404, { error: `No backups in ${MOVE_ROOT}.` }), true);
      const names = readdirSync(folder).filter(
        (n) => n.toLowerCase().endsWith('.json') && statSync(join(folder, n)).isFile(),
      );
      const day = folder.split(sep).at(-1);
      /* ?peek: which day and which files, without them */
      if (url.searchParams.has('peek')) json(200, { folder, day, names });
      else
        json(200, {
          folder,
          day,
          files: names.map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') })),
        });
      return true;
    }
    if (
      url.pathname === '/__select/move-report' &&
      req.method === 'POST' &&
      req.headers['x-select'] === 'move' &&
      folder
    ) {
      void bodyOf(req, 1 << 20).then(
        (text) => {
          const file = join(folder, `What came into Select at ${port}.md`);
          writeFileSync(file, text);
          json(200, { written: file });
        },
        () => json(413, { error: 'Too long.' }),
      );
      return true;
    }
    json(405, { error: 'Not so.' });
    return true;
  }
  /* Notes on the app (v2/real-use/PLAN.md Phase 2): written by Select's own page on this computer as
     they change, beside V2's own data (or this port's hub when Select runs from the code), for the
     next round of work to read. Never from the phone's way in, never from another page. */
  if (
    url.pathname === '/__select/app-notes' &&
    req.method === 'POST' &&
    req.headers['x-select'] === 'app-notes' &&
    fromHere(req)
  ) {
    void bodyOf(req, 2 << 20).then(
      (text) => {
        try {
          const file = appNotesFile();
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, text);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify({ written: file }));
        } catch (e) {
          res.writeHead(500).end(String(e?.message ?? e));
        }
      },
      () => res.writeHead(413).end('Too long.'),
    );
    return true;
  }
  return false;
}

/** Where the notes on the app are written: V2's own folder, else this port's hub. */
const appNotesFile = () =>
  join(
    process.env.SELECT_HUB ? dirname(resolve(process.env.SELECT_HUB)) : HUB,
    'Notes on the app.md',
  );

/* ------------------------------------------------------------------ your phone (V2 Phase 19) */

/* Select's hub: what the computer and a paired phone exchange (scripts/lib/hub.mjs), in a folder of
   this computer's own; made the first time it is asked for */
const HUB = hubDir(port);
let hubOpen = null;
const hub = () => (hubOpen ??= hubAt(HUB));
/* the phone's way in, only while its side is on: HTTPS beside Select's address, and on the next a
   plain page that hands over the certificate to install once */
const PHONE_PORT = port + 1;
const CERT_PORT = port + 2;
let phoneServers = [];
const phoneHosts = () =>
  process.env.SELECT_PHONE_HOSTS ? process.env.SELECT_PHONE_HOSTS.split(',') : homeAddresses();
/** A request from this computer itself (not through the phone's way in, whatever its address). */
const fromHere = (req) => LOCAL.has(req.socket?.remoteAddress ?? '') && !req.socket?.__selectPhone;

/** The computer's root and its certificate for these addresses, made once and kept in the hub. */
function certsFor(ips) {
  const dir = join(HUB, 'certs');
  mkdirSync(dir, { recursive: true });
  const read = (f) => {
    try {
      return JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch {
      return null;
    }
  };
  let root = read('root.json');
  if (!root) {
    root = rootCert('Select on this computer');
    writeFileSync(join(dir, 'root.json'), JSON.stringify(root));
  }
  let server = read('server.json');
  if (!server || !ips.every((ip) => stillGood(root, server, ip))) {
    server = serverCert(root, { ips });
    writeFileSync(join(dir, 'server.json'), JSON.stringify(server));
  }
  return { root, server };
}

/** The page on the phone's plain way in: the certificate, and where Select is once it is installed. */
function certPage(req, res, root, host) {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/select.crt') {
    res
      .writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="select.crt"',
      })
      .end(root.cert);
    return;
  }
  const at = `https://${host}:${PHONE_PORT}/`;
  res
    .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    .end(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>Select on your phone</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:34em;margin:2em auto;padding:0 16px;background:#111316;color:#e8eaed}` +
        `a{color:#8ab4ff}ol{padding-left:1.2em}li{margin:.6em 0}.b{display:inline-block;padding:12px 16px;border:1px solid #2a2f36;border-radius:10px;text-decoration:none}</style>` +
        `<h1 style="font-size:20px;font-weight:500">Select on your phone</h1><ol>` +
        `<li><a class="b" href="/select.crt">The computer's certificate</a>: download it and install it once. ` +
        `On an iPhone: Settings, Profile Downloaded, Install; then General, About, Certificate Trust Settings, turn it on. ` +
        `On Android: Settings, Security, Install a certificate, CA certificate.</li>` +
        `<li>Open <a href="${at}">${at}</a>, and add it to your home screen.</li>` +
        `<li>Pair it with the code your computer shows, in Select's Settings, Your phone.</li></ol>` +
        `<p style="color:#959ea9">Nothing goes through the internet: the phone speaks only to this computer, on your Wi-Fi.</p>`,
    );
}

/** The phone's side turned on (its ways in opened) or off (closed). */
function phoneSide(on) {
  for (const s of phoneServers) s.close();
  phoneServers = [];
  hub().setPhone(on);
  if (!on) return [];
  const hosts = phoneHosts();
  const ips = hosts.filter((h) => /^\d+\.\d+\.\d+\.\d+$/.test(h));
  const { root, server } = certsFor(ips);
  for (const host of hosts) {
    const s = createSecure({ key: server.key, cert: server.cert }, handler);
    s.on('secureConnection', (sock) => {
      sock.__selectPhone = true;
    });
    s.on('error', (e) => console.error(`The phone's way in on ${host}: ${e.message}`));
    s.listen(PHONE_PORT, host);
    phoneServers.push(s);
    const c = createServer((req, res) => certPage(req, res, root, host));
    c.on('error', () => {});
    c.listen(CERT_PORT, host);
    phoneServers.push(c);
  }
  return hosts.map((h) => ({
    select: `https://${h}:${PHONE_PORT}/`,
    certificate: `http://${h}:${CERT_PORT}/`,
  }));
}

/* Presence Select's files (v2/presence/PLAN.md Phase 6): the small pictures of the next fourteen
   days for the phone, and the outbox of full-size files until a post goes out; in the hub's own
   folder, never in the backup */
let filesOpen = null;
const postFilesHere = () => (filesOpen ??= postFiles(join(HUB, 'files')));

/** Your Pictures folder, wherever Windows keeps it (OneDrive's, often), else the home's Pictures. */
function picturesFolder() {
  if (process.platform === 'win32')
    try {
      const out = execFileSync(
        'reg',
        [
          'query',
          'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
          '/v',
          'My Pictures',
        ],
        { encoding: 'utf8', windowsHide: true },
      );
      const m = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(out);
      if (m) return m[1].replace(/%([^%]+)%/g, (all, k) => process.env[k] ?? all);
    } catch {
      /* no such key: the home's own */
    }
  return join(homedir(), 'Pictures');
}
/* the originals of the pictures you drop into Presence (asked for on 8 October 2026): where V2.exe
   says (your Pictures › Select V4), your own Select's at 9500 in your Pictures › Select V4 dev, and any
   other port's (a test's) in its hub's own folder, never in yours */
const KEPT =
  process.env.SELECT_PICTURES ||
  (port === 9500 ? join(picturesFolder(), 'Select V4 dev') : join(HUB, 'kept'));
const keptOpen = {};
/* Presence's originals, your journey's photos in Exercise (v2/exercise/PLAN.md Phase 60), and Tool's
   snapshots (v2/tool/PLAN.md Phase 5) */
const KEPT_APPS = { presence: 'Presence', exercise: 'Exercise', tool: 'Tool' };
const keptHere = (app = 'presence') => (keptOpen[app] ??= keptPictures(KEPT, KEPT_APPS[app]));

/** The files' own address: the computer puts them; the computer and a paired phone read them. */
function filesApi(req, res, url) {
  if (!url.pathname.startsWith('/__select/files/')) return false;
  const json = (status, body) =>
    res
      .writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      .end(JSON.stringify(body));
  const here = fromHere(req);
  const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const phone = !here && hubExists(HUB) ? hub().deviceOf(token) : null;
  if (!here && !phone) {
    json(401, { error: 'This phone is not paired with the computer yet.' });
    return true;
  }
  const parts = url.pathname.slice('/__select/files/'.length).split('/').map(decodeURIComponent);
  const fail = (e) => json(e?.status ?? 400, { error: e?.message ?? 'That could not be done.' });
  const send = (got) => {
    if (!got) return json(404, { error: 'Not there.' });
    res.writeHead(200, {
      'Content-Type': got.type,
      'Content-Length': got.bytes,
      'Cache-Control': 'no-store',
    });
    postFilesHere().stream(got.file).pipe(res);
  };
  try {
    if (parts[0] === 'hello' && req.method === 'GET') {
      json(200, { here, ...postFilesHere().outbox().held, most: postFilesHere().outbox().most });
      return true;
    }
    if (parts[0] === 'pictures') {
      if (parts.length === 1 && req.method === 'GET')
        json(200, { pictures: postFilesHere().pictures() });
      else if (parts.length === 2 && req.method === 'GET') send(postFilesHere().picture(parts[1]));
      else if (parts.length === 2 && req.method === 'PUT' && here) {
        let meta = {};
        try {
          meta = JSON.parse(decodeURIComponent(String(req.headers['x-select-meta'] ?? '{}')));
        } catch {
          meta = {};
        }
        void postFilesHere()
          .putPicture(parts[1], meta, req)
          .then((r) => json(200, r), fail);
      } else json(404, { error: 'Not so.' });
      return true;
    }
    /* pictures a phone asked for as it opened a post; the computer's Select sends them */
    if (parts[0] === 'wants' && parts.length === 1) {
      if (req.method === 'GET' && here) json(200, { ids: postFilesHere().wants() });
      else if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => {
          body += c;
          if (body.length > 20_000) req.destroy();
        });
        req.on('end', () => {
          try {
            json(200, { asked: postFilesHere().want(JSON.parse(body || '{}').ids) });
          } catch (e) {
            fail(e);
          }
        });
      } else json(404, { error: 'Not so.' });
      return true;
    }
    /* a file of Document Select's, from the device that has it to the one that asked as it was opened
       (v3/next/PLAN.md Phase 16): asked for by its fingerprint, sent by the other, taken, let go */
    if (parts[0] === 'documents') {
      const who = here ? 'computer' : phone;
      const id = parts[1] ?? '';
      if (parts.length !== 2) json(404, { error: 'Not so.' });
      else if (id === 'asked' && req.method === 'GET')
        json(200, {
          ids: postFilesHere()
            .askedOf(who)
            .map((a) => a.id),
        });
      else if (id === 'asked' && req.method === 'POST')
        void bodyOf(req, 20_000).then((t) => {
          const asked = postFilesHere().askDocuments(JSON.parse(t || '{}').ids, who);
          /* and whether another device is there to send it: its Select open, and asking */
          json(200, { asked, awake: awakeBut(who) });
          if (asked) wake(who);
        }, fail);
      else if (req.method === 'GET') {
        /* looked for while it is on its way: nothing yet is not an error */
        const got = postFilesHere().document(id);
        if (got) send(got);
        else res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      } else if (req.method === 'PUT')
        void postFilesHere()
          .putDocument(
            id,
            String(req.headers['content-type'] ?? ''),
            req,
            Number(req.headers['content-length']) || 0,
          )
          .then((r) => json(200, r), fail);
      else if (req.method === 'DELETE') json(200, { gone: postFilesHere().dropDocument(id) });
      else json(404, { error: 'Not so.' });
      return true;
    }
    /* the originals of the pictures you drop into Presence, in a folder of yours: where it is, an
       original put (Select's own header, which no other site can send), and the folder opened */
    if (parts[0] === 'kept' && here) {
      const app = String(req.headers['x-select'] ?? '');
      const ours = app in KEPT_APPS;
      if (parts.length === 1 && req.method === 'GET') json(200, { at: keptHere().at });
      else if (parts.length === 3 && req.method === 'PUT' && ours)
        void keptHere(app)
          .put(
            parts[1],
            parts[2],
            url.searchParams.get('day') ?? '',
            String(req.headers['content-type'] ?? ''),
            req,
            Number(req.headers['content-length']) || 0,
          )
          .then((r) => json(200, { ...r, at: keptHere(app).folderOf(parts[1]) }), fail);
      else if (parts.length === 2 && req.method === 'POST' && ours) {
        const dir = keptHere(app).folderOf(parts[1]);
        mkdirSync(dir, { recursive: true });
        if (process.platform === 'win32')
          spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref();
        else if (process.platform === 'darwin')
          spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref();
        json(200, { opened: dir });
      } else json(404, { error: 'Not so.' });
      return true;
    }
    if (parts[0] === 'outbox') {
      if (parts.length === 1 && req.method === 'GET')
        json(200, postFilesHere().outbox(url.searchParams.get('post') ?? ''));
      else if (parts.length === 3 && req.method === 'GET')
        send(postFilesHere().outboxFile(parts[1], parts[2]));
      else if (parts.length === 3 && req.method === 'PUT' && here)
        void postFilesHere()
          .putOutbox(
            parts[1],
            parts[2],
            String(req.headers['content-type'] ?? ''),
            url.searchParams.get('day') ?? '',
            req,
            Number(req.headers['content-length']) || 0,
          )
          .then((r) => json(200, r), fail);
      else if (parts.length === 2 && req.method === 'DELETE')
        json(200, { cleared: postFilesHere().clearOutbox(parts[1]) });
      else json(404, { error: 'Not so.' });
      return true;
    }
  } catch (e) {
    fail(e);
    return true;
  }
  json(404, { error: 'Not so.' });
  return true;
}

let wrongCodes = 0;
setInterval(() => (wrongCodes = 0), 10 * 60_000).unref?.();

/*
 * Pulls held open until another device's row comes (v2/tool/PLAN.md Phase 19): a device asking with
 * `wait` is answered the moment a push brings it something, or after that many seconds with nothing,
 * so a phone's change is on the computer within a moment of reaching it, not at the next ask.
 */
const waiting = new Set();
/* each ask for a file is told to a device once: one it cannot send is not told again and again, and
   the device that asks says it anew while it still waits */
const told = new Map();
/** When each device last asked for what is new: one whose Select is open asks again at once, or every fifteen seconds. */
const lastAsked = new Map();
const awakeBut = (device) =>
  [...waiting].some((w) => w.device !== device) ||
  [...lastAsked].some(([d, at]) => d !== device && Date.now() - at < 25_000);
const freshFor = (device) => {
  const had = told.get(device) ?? new Set();
  return postFilesHere()
    .askedOf(device)
    .filter((a) => !had.has(`${a.id} ${a.at}`));
};
/** What a device is answered: the other's changes, and the files the other asks it for. */
const pulled = (device, since, open) => ({
  ...hub().pull(device, since, open),
  asked: freshFor(device),
});
/** The answer as it goes: what it tells of is told. */
const telling = (device, got) => {
  if (got.asked.length)
    told.set(
      device,
      new Set(
        postFilesHere()
          .askedOf(device)
          .map((a) => `${a.id} ${a.at}`),
      ),
    );
  return { ...got, asked: got.asked.map((a) => a.id) };
};
function wake(pusher) {
  for (const w of [...waiting]) {
    if (w.device === pusher) continue;
    const got = pulled(w.device, w.since, w.open);
    if (!got.rows.length && !got.asked.length) continue;
    waiting.delete(w);
    clearTimeout(w.timer);
    w.send(telling(w.device, got));
  }
}

/** The hub's own address: hello, the phone's side, pairing, and the exchange itself. */
function hubApi(req, res, url) {
  if (!url.pathname.startsWith('/__select/hub/')) return false;
  const json = (status, body) =>
    res
      .writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      .end(JSON.stringify(body));
  const what = url.pathname.slice('/__select/hub/'.length);
  const here = fromHere(req);
  const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const device = here ? 'computer' : hub().deviceOf(token);
  const body = () => bodyOf(req, 64 * 1024 * 1024).then((t) => (t ? JSON.parse(t) : {}));
  const fail = () => json(400, { error: 'That could not be read.' });
  if (what === 'hello' && req.method === 'GET') {
    json(200, {
      here,
      hub: hub().settings.id,
      paired: !!device,
      phone: hub().settings.phone,
      ...(here
        ? {
            ways: hub().settings.phone
              ? phoneHosts().map((h) => ({
                  select: `https://${h}:${PHONE_PORT}/`,
                  certificate: `http://${h}:${CERT_PORT}/`,
                }))
              : [],
            devices: hub().listDevices(),
            summary: hub().summary(),
          }
        : {}),
    });
    return true;
  }
  if (what === 'phone' && req.method === 'POST' && here) {
    void body().then((b) => json(200, { phone: !!b.on, ways: phoneSide(!!b.on) }), fail);
    return true;
  }
  if (what === 'code' && req.method === 'POST' && here) {
    json(200, hub().code());
    return true;
  }
  if (what === 'forget' && req.method === 'POST' && here) {
    void body().then((b) => {
      hub().forget(String(b.device ?? ''));
      json(200, { devices: hub().listDevices() });
    }, fail);
    return true;
  }
  if (what === 'pair' && req.method === 'POST') {
    if (wrongCodes > 20) {
      json(429, { error: 'Too many codes tried: wait ten minutes.' });
      return true;
    }
    void body().then((b) => {
      const got = hub().pair(b.code, b.name);
      if (got) json(200, got);
      else {
        wrongCodes++;
        json(403, { error: 'That code is not one this computer gave, or it has run out.' });
      }
    }, fail);
    return true;
  }
  if (!device) {
    json(401, { error: 'This phone is not paired with the computer yet.' });
    return true;
  }
  if (what === 'push' && req.method === 'POST') {
    void body().then((b) => {
      json(200, hub().push(device, b.rows, Number(b.now)));
      wake(device);
    }, fail);
    return true;
  }
  if (what === 'pull' && req.method === 'GET') {
    lastAsked.set(device, Date.now());
    const since = url.searchParams.get('since');
    const open = url.searchParams.get('open') === '1';
    const got = pulled(device, since, open);
    const wait = Math.min(25, Math.max(0, Number(url.searchParams.get('wait')) || 0));
    if (got.rows.length || got.asked.length || !wait) {
      json(200, telling(device, got));
      return true;
    }
    const w = { device, since, open, send: (g) => json(200, g), timer: null };
    w.timer = setTimeout(() => {
      waiting.delete(w);
      json(200, telling(device, pulled(device, since, open)));
    }, wait * 1000);
    waiting.add(w);
    req.on('close', () => {
      if (waiting.delete(w)) clearTimeout(w.timer);
    });
    return true;
  }
  json(404, { error: 'Not so.' });
  return true;
}

/*
 * Who may ask. Anything on this computer can reach this server, a website open in the same browser or
 * another one too: it could send to the phone's hub, and, under a name of its own that it points at this
 * computer, read from it. So a request must come by one of this computer's own names, and what does or
 * gives something (Select's own addresses, Finance's, the library's) only to Select's own pages. A paired
 * phone has its own door and its own key. (14 December 2026, before the first launch.)
 */
const NAMES = new Set(
  [
    '127.0.0.1',
    'localhost',
    '[::1]',
    ...(port === REAL || process.argv.includes('--wifi')
      ? [...homeAddresses(), hostname().toLowerCase(), `${hostname().toLowerCase()}.local`]
      : []),
  ].map((n) => `${n}:${port}`),
);
const DOES = /^\/(?:__select|api|spiritual\/library)(?:\/|$)/;
function welcome(req, url) {
  if (req.socket.__selectPhone) return true;
  const host = String(req.headers.host ?? '').toLowerCase();
  if (host && !NAMES.has(host)) return false;
  if (!DOES.test(url.pathname)) return true;
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${host}`;
}

const handler = (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!welcome(req, url)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not for this page.');
    return;
  }
  if (hubApi(req, res, url)) return;
  if (filesApi(req, res, url)) return;
  /* adding a book (v2/books/PLAN.md Phase 2): this computer's pages, or a paired phone's */
  if (
    booksApi(req, res, url, LOCAL.has(req.socket.remoteAddress ?? '') || !!req.socket.__selectPhone)
  )
    return;
  /* a course of your own, read from YouTube by its link (v2/courses/PLAN.md Phase 5) */
  if (
    coursesApi(
      req,
      res,
      url,
      LOCAL.has(req.socket.remoteAddress ?? '') || !!req.socket.__selectPhone,
    )
  )
    return;
  /* a barcode, and a recipe's link, for Diet Select (v2/diet/PLAN.md Phases 3 and 4) */
  if (
    foodApi(req, res, url, LOCAL.has(req.socket.remoteAddress ?? '') || !!req.socket.__selectPhone)
  )
    return;
  /* Spiritual Select's books and pictures, and its library's state (bringing in: this computer) */
  if (spiritual?.(req, res, url, LOCAL.has(req.socket.remoteAddress ?? ''))) return;
  if (own(req, res, url)) return;
  if (url.pathname.startsWith('/api/')) return void api(req, res, url);
  files(req, res, url);
};

/* ------------------------------------------------------------------ listening */

/** Your private network's addresses (10.x, 172.16–31.x, 192.168.x): the phone's way in, on 9500. */
function homeAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const [x, y] = a.address.split('.').map(Number);
      if (x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168))
        out.push(a.address);
    }
  return out;
}

async function stopEarlierCopy() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/__select`, {
      signal: AbortSignal.timeout(800),
    });
    const j = await r.json();
    if (!j.select) return;
    /* an open Select App's server is never this one's to stop: this one goes */
    if (j.app && !IN_APP) {
      console.error(
        `Select App is open on ${port} (since ${j.started}): its server is left as it is, and this one does not start.`,
      );
      process.exit(1);
    }
    console.log(`Stopping the copy of Select left running on ${port} (since ${j.started})…`);
    await fetch(`http://127.0.0.1:${port}/__select/stop`, {
      method: 'POST',
      headers: IN_APP ? { 'x-select-app': '1' } : {},
    }).catch(() => {});
    for (let i = 0; i < 40; i++) {
      await new Promise((ok) => setTimeout(ok, 100));
      const still = await fetch(`http://127.0.0.1:${port}/__select`, {
        signal: AbortSignal.timeout(300),
      }).then(
        () => true,
        () => false,
      );
      if (!still) return;
    }
  } catch {
    /* nothing there, or not Select: listening will say */
  }
}

await stopEarlierCopy();
const listeners = [['127.0.0.1'], ['::1']];
if (port === REAL || process.argv.includes('--wifi'))
  for (const a of homeAddresses()) listeners.push([a]);
let opened = 0;
for (const [host] of listeners) {
  const s = createServer(handler);
  s.on('error', (e) => {
    if (host === '127.0.0.1') {
      console.error(`Select could not listen on ${port}: ${e.message}`);
      process.exit(1);
    }
  });
  s.listen(port, host, () => {
    opened++;
    if (host === '127.0.0.1') {
      console.log(`Select: http://localhost:${port}/  (Ctrl+C to stop)`);
      const apps = APPS.filter((a) => !APPS.find((p) => p.id === a.parent)?.group).length;
      console.log(`  ${apps} apps in ${FAMILIES.length} families; Finance's hub: ${hubFolder}`);
      if (spiritual) console.log(`  Spiritual Select's library: ${spiritualFolder}`);
    } else if (host !== '::1')
      console.log(`  For your phone on this Wi-Fi: http://${host}:${port}/`);
  });
}
void opened;

/* Select's phone side, if it was left on (V2 Phase 19) */
if (hubExists(HUB) && hub().settings.phone) phoneSide(true);

/* Finance's phone side, if it was left on in Select's own hub (the hub opened only then) */
if (hubSummary(hubFolder).sync)
  void financeApi()
    .then(({ hub }) => listenAtHome(hub.settings.sync))
    .catch(() => undefined);
