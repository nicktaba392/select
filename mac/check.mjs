/*
 * Select V4 checked on a real Mac, as it would be used there. Two at once, each with a place and an address of its own:
 *   kept      opens, Today draws, every app opens inside it, a backup made on Windows is brought in and counted, a backup is taken here, the Spiritual
 *             library is brought in, a page that crashes comes back, and what was kept is there after it is closed and opened again
 *   window    on the screen: its three buttons and the room for them, the menu, the keys that open the log line, the red button, the Dock, the whole
 *             screen and back, copy and paste, and quitting
 *   node check.mjs --exe=<…/Contents/MacOS/Select V4> --out=<pictures> [--backup=<from Windows> --counts=<its counts>] [--only=kept|window]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const arg = (n, d = '') => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const EXE = arg('exe');
const OUT = arg('out', '.');
const ONLY = arg('only');
const MAC = process.platform === 'darwin';
const { _electron: electron } = createRequire(join(arg('tools', process.cwd()), 'package.json'))('playwright');
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
let bad = 0;
const say = (ok, what) => {
  if (!ok) bad++;
  console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s ${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const answers = (port) => fetch(`http://127.0.0.1:${port}/__select`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
const stopped = async (port) => { for (let i = 0; i < 40 && (await answers(port)); i++) await wait(200); return !(await answers(port)); };
/* the app's own folder: beside the program on Windows, in the bundle on a Mac */
const APPDIR = MAC ? join(dirname(EXE), '..', 'Resources', 'app') : join(dirname(EXE), 'resources', 'app');
const { APPS } = await import(pathToFileURL(join(APPDIR, 'select', 'shell', 'registry.mjs')).href);
const errors = [];
const open = async (env) => {
  const app = await electron.launch({ executablePath: EXE, env: { ...process.env, ...env }, timeout: 90_000 });
  const page = await app.firstWindow({ timeout: 90_000 });
  page.on('pageerror', (e) => errors.push(String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.locator('.bd-grid, .bd-hello, .bd-slot').first().waitFor({ timeout: 90_000 });
  return { app, page };
};
const shot = (page, name) => page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82, timeout: 8000 }).catch((e) => console.log(`     no picture of ${name}: ${String(e).split('\n')[0]}`));
const screenShot = (name) => { if (MAC) try { execFileSync('screencapture', ['-x', '-t', 'jpg', join(OUT, `${name}.jpg`)], { timeout: 15_000 }); } catch (e) { console.log(`     no picture of the screen: ${String(e).split('\n')[0]}`); } };
const rows = (page) => page.evaluate(async () => { const d = window.__selectData; await d.ready; const t = (await d.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' ORDER BY name")).map((r) => r.name); const o = {}; for (const n of t) { const c = Number((await d.query(`SELECT COUNT(*) AS n FROM "${n}"`))[0].n); if (c) o[n] = c; } return o; });
/* the frame that is on: the app's own page, or the one inside a family's */
const inside = async (page) => { const h = await page.$('iframe.frame.is-on'); let f = h && (await h.contentFrame()); const g = f && (await f.$('iframe.frame.is-on').catch(() => null)); return (g && (await g.contentFrame())) ?? f; };

/* ------------------------------------------------------------------ kept */
async function kept() {
  const port = 8341;
  const data = mkdtempSync(join(tmpdir(), 'select-kept-'));
  const env = { SELECT_CHECK_DATA: data, SELECT_CHECK_PORT: String(port) };
  let { app, page } = await open(env);
  /* a window never on the screen draws nothing on a Mac: shown, without taking the keys */
  if (MAC) await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 60, width: 1280, height: 800 }); w.showInactive(); });
  try {
    say(true, `kept: opens, and Today draws (${await page.evaluate(() => navigator.platform)})`);
    say((await app.evaluate(({ app: a }) => a.getPath('userData'))) === data, 'kept: what it keeps is in its own folder');
    const file = arg('backup');
    if (file) {
      await page.evaluate(() => (location.hash = '#/backups'));
      await page.getByLabel('A backup file').setInputFiles(file);
      await page.getByRole('button', { name: 'Bring it back' }).click({ timeout: 60_000 });
      await page.getByText(/was brought back/).waitFor({ timeout: 180_000 });
      await wait(1500);
      await page.evaluate(() => (location.hash = '#/'));
      await wait(2500);
      say(await page.getByText('Buy milk').first().isVisible().catch(() => false) || (await page.evaluate(() => document.body.textContent.includes('Buy milk'))) || (await page.evaluate(() => window.__selectData.query("SELECT COUNT(*) AS n FROM tool_rows WHERE v LIKE '%Buy milk%'").then((r) => Number(r[0].n) > 0))), 'kept: the to-do written on Windows is there');
      await shot(page, 'kept-today');
    }
    /* every app, once */
    const slow = [];
    const empty = [];
    const seen = errors.length;
    for (const a of APPS) {
      const t = Date.now();
      await page.evaluate((id) => (location.hash = `#/app/${id}`), a.id);
      let drawn = 0;
      for (let i = 0; i < 60 && drawn < 60; i++) { await wait(120); const f = await inside(page); drawn = f && f.url().length > 12 ? await f.evaluate(() => (document.body?.innerText ?? '').trim().length).catch(() => 0) : 0; }
      if (drawn < 60) empty.push(`${a.id} (${drawn})`);
      if (Date.now() - t > 4000) slow.push(`${a.id} ${((Date.now() - t) / 1000).toFixed(1)} s`);
      if (['body/diet', 'tool/plan', 'finance/finance', 'mind/books', 'calendar/calendar-select', 'work/work-select'].includes(a.id)) { await wait(700); await shot(page, `app-${a.id.split('/').pop()}`); }
    }
    say(!empty.length, `kept: ${APPS.length - empty.length} of ${APPS.length} apps open inside it${empty.length ? `; empty: ${empty.join(', ')}` : ''}${slow.length ? ` (slow: ${slow.slice(0, 5).join(', ')})` : ''}`);
    say(errors.length === seen, `kept: no page had an error${errors.length > seen ? `: ${[...new Set(errors.slice(seen))].slice(0, 4).join(' || ')}` : ''}`);
    if (file) {
      /* what the person keeps, counted after every app has been opened (each copies its own when it is); the search's tables and the catalogues are made
         again by themselves */
      const want = JSON.parse(readFileSync(arg('counts'), 'utf8'));
      const got = await rows(page);
      const less = ['tool_rows', 'select_notes', 'sleep_episodes', 'work_profiles', 'book_shelves', 'net_family_people'].filter((k) => (got[k] ?? 0) < (want[k] ?? 0));
      say(!less.length, `kept: a backup from Windows is brought in${less.length ? `, but fewer of ${less.map((k) => `${k} ${got[k] ?? 0} of ${want[k]}`).join(', ')}` : ', nothing missing'}`);
    }
    /* the Spiritual library, which is in the download: brought in by itself as Spiritual Select opens (the walk above has opened it) */
    await page.evaluate(() => (location.hash = '#/app/spiritual/baptist'));
    await wait(2500);
    const library = () => page.evaluate(() => fetch('/spiritual/library').then((r) => r.json()).catch(() => ({})));
    let lib = await library();
    const from = Date.now();
    for (let i = 0; i < 300 && !(lib.there && !lib.job?.running && lib.files > 5000 && !lib.job); i++) { if (lib.there && lib.job?.done === lib.job?.total) break; await wait(700); lib = await library(); }
    await page.evaluate(() => (location.hash = '#/')); await wait(600);
    await page.evaluate(() => (location.hash = '#/app/spiritual/baptist')); await wait(4000);
    const f = await inside(page);
    const psalm = await f?.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
    say(lib.there && !/Bringing the library in/.test(psalm), `kept: the Spiritual library is brought in: ${lib.files} files, ${Math.round((lib.bytes ?? 0) / 1048576)} MB, waited ${Math.round((Date.now() - from) / 1000)} s`);
    await shot(page, 'app-protestant');
    /* a backup taken here */
    await page.evaluate(() => (location.hash = '#/backups'));
    await page.getByRole('button', { name: 'Back up everything' }).click();
    await page.getByText(/^Saved Select backup /).waitFor({ timeout: 180_000 });
    await wait(1500);
    const saved = existsSync(join(data, 'downloads')) ? readdirSync(join(data, 'downloads')).find((x) => x.endsWith('.select')) : '';
    say(!!saved, saved ? `kept: a backup taken here, ${(statSync(join(data, 'downloads', saved)).size / 1048576).toFixed(0)} MB` : 'kept: no backup was saved');
    /* a page that crashes comes back */
    await page.evaluate(() => (location.hash = '#/'));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
    let back = false;
    for (let i = 0; i < 60 && !back; i++) { await wait(500); back = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0].webContents; return !w.isCrashed() && !w.isLoading() && w.executeJavaScript("!!document.querySelector('.rail, .bar, .bd-grid')"); }).catch(() => false); }
    say(back, 'kept: a page that crashes comes back by itself');
    await app.close().catch(() => {});
    say(await stopped(port), 'kept: closed, its server stops with it');
    ({ app, page } = await open(env));
    await wait(1500);
    const again = await rows(page);
    say((again.tool_rows ?? 0) > 0 || !file, `kept: opened again, everything is still there (${again.tool_rows ?? 0} of Tool's rows, ${again.select_notes ?? 0} notes)`);
  } catch (e) { say(false, `kept: ${String(e?.message ?? e).split('\n').slice(0, 2).join(' ')}`); await shot(page, 'kept-stopped'); }
  await app.close().catch(() => {});
  try { const log = readFileSync(join(data, 'select.log'), 'utf8').split('\n').filter((l) => / ! /.test(l)); if (log.length) console.log(`     its log says: ${log.slice(0, 6).map((l) => l.slice(0, 260)).join('\n       ')}`); } catch { /* none */ }
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

/* ------------------------------------------------------------------ the window */
async function onScreen() {
  const port = 8342;
  const { app, page } = await open({ SELECT_CHECK_PORT: String(port) });
  const win = (what) => app.evaluate(({ BrowserWindow }, w) => { const b = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/capture')); return w === 'close' ? b.close() : w === 'full' ? b.setFullScreen(true) : w === 'unfull' ? b.setFullScreen(false) : { visible: b.isVisible(), full: b.isFullScreen(), bounds: b.getBounds(), title: b.getTitle() }; }, what);
  const corner = () => page.evaluate(() => { const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.right, b.bottom].map(Math.round); }; const o = navigator.windowControlsOverlay; const t = o?.getTitlebarAreaRect?.(); return { cls: document.documentElement.className, shown: o?.visible, area: t && [t.x, t.y, t.width, t.height].map(Math.round), rail: r('.rail-btn'), bar: r('.bar > *'), end: r('.bar > :last-child'), w: innerWidth, h: innerHeight, pad: getComputedStyle(document.querySelector('.bar') ?? document.body).padding, said: document.querySelector('.bar-goto kbd')?.textContent }; });
  try {
    await wait(2500);
    const w = await win();
    say(w.visible, `window: on the screen, ${w.bounds.width} by ${w.bounds.height}, "${w.title}"`);
    const c = await corner();
    console.log(`     ${JSON.stringify(c)}`);
    if (MAC) {
      say(/mac-lights/.test(c.cls) && c.rail[1] >= 50 && c.bar[0] >= 84, 'window: there is room for its three buttons at the top left');
      say(c.said === '⌘K', `window: the keys are named as a Mac names them (${c.said})`);
    }
    screenShot('screen-today');
    await shot(page, 'window-today');
    /* the menu and the keys */
    const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((i) => `${i.label}: ${i.submenu?.items.filter((x) => x.type !== 'separator').map((x) => x.label).join(', ')}`) ?? null);
    if (MAC) { say(!!menu && menu.length >= 6 && /Copy/.test(menu.join()) && /Quit Select V4/.test(menu.join()), `window: its menu: ${(menu ?? []).map((m) => m.split(':')[0]).join(', ')}`); console.log(`     ${(menu ?? []).join('\n     ')}`); }
    say(await app.evaluate(({ globalShortcut }, k) => globalShortcut.isRegistered(k), MAC ? 'Shift+Command+Space' : 'Control+Alt+Space'), 'window: the keys that open the log line are its own');
    if (MAC) {
      const ps = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').find((l) => l.includes('serve.mjs') && l.includes(String(port)));
      say(/Helper/.test(ps ?? ''), 'window: its server runs by the helper, so it is not a second program in the Dock');
    }
    /* the pages it opens from the menu */
    if (MAC) { await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((x) => x.label.startsWith('Settings')).click()); await wait(1800); say((await page.evaluate(() => location.hash)).startsWith('#/settings'), 'window: Settings opens from the menu'); await page.evaluate(() => (location.hash = '#/')); await wait(1200); }
    /* written, copied and pasted by the Mac's own keys */
    const box = page.locator('[aria-label="Thought 1"]').first();
    await box.click(); await page.keyboard.type('Tea at five');
    if (MAC) {
      let by = 'the menu';
      try { for (const k of ['a', 'c']) execFileSync('osascript', ['-e', `tell application "System Events" to keystroke "${k}" using command down`], { timeout: 8000, stdio: 'pipe' }); await wait(500); by = 'the keyboard'; }
      catch { await app.evaluate(({ Menu }) => { const e = Menu.getApplicationMenu().items.find((i) => i.role === 'editmenu' || i.label === 'Edit').submenu.items; for (const r of ['selectall', 'copy']) e.find((x) => x.role === r).click(); }); await wait(500); }
      const got = await app.evaluate(({ clipboard }) => clipboard.readText());
      say(got.trim() === 'Tea at five', `window: ⌘A and ⌘C by ${by}: "${got.trim().slice(0, 40)}"`);
    }
    /* the log line, by its keys, from another program */
    if (MAC) {
      const small = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((b) => b.isVisible() && b.getBounds().width === 640).length);
      try { execFileSync('osascript', ['-e', 'tell application "Finder" to activate', '-e', 'delay 0.6', '-e', 'tell application "System Events" to key code 49 using {shift down, command down}'], { timeout: 12_000, stdio: 'pipe' }); } catch (e) { console.log(`     the keys could not be pressed: ${String(e).split('\n')[0]}`); }
      let up = 0; for (let i = 0; i < 25 && !up; i++) { await wait(200); up = await small(); }
      await wait(1800); screenShot('screen-log-line');
      say(up === 1, 'window: ⇧⌘Space opens the log line over the Finder');
      const line = app.windows().find((w) => w.url().includes('#/capture'));
      if (line) { await line.locator('input, textarea').first().waitFor({ timeout: 8000 }).catch(() => {}); await line.keyboard.type('Water the plants tomorrow'); await line.keyboard.press('Escape'); await wait(700); say((await small()) === 0, 'window: Esc puts it away'); }
      await app.evaluate(({ app: a }) => a.emit('activate', {}, false)); await wait(700);
    }
    /* the red button puts it away, the Dock brings it back */
    await win('close'); await wait(900);
    say(!(await win()).visible && (await answers(port)), 'window: closed, it waits with its reminders');
    if (MAC) { await app.evaluate(({ app: a }) => a.emit('activate', {}, false)); await wait(900); say((await win()).visible, 'window: its icon in the Dock brings it back'); }
    /* the whole screen */
    if (MAC) {
      await win('full'); await wait(3500);
      const f = await corner(); console.log(`     over the whole screen: ${JSON.stringify(f)}`);
      say((await win()).full && !/mac-lights/.test(f.cls) && f.rail[1] < 20, 'window: over the whole screen, with no empty corner');
      screenShot('screen-full');
      await win('close'); await wait(3500);
      const x = await win(); say(!x.visible && !x.full, 'window: closed from the whole screen, no black screen is left');
      await app.evaluate(({ app: a }) => a.emit('activate', {}, false)); await wait(1500);
      say(/mac-lights/.test((await corner()).cls), 'window: a window again, its buttons have their room again');
    }
    /* another program in front: its three buttons are still seen; in White too */
    if (MAC) {
      const front = () => { try { execFileSync('osascript', ['-e', 'tell application "Finder" to activate'], { timeout: 8000, stdio: 'pipe' }); } catch { /* as it is */ } };
      front(); await wait(1200); screenShot('screen-behind');
      await page.evaluate(() => localStorage.setItem('select.lamp', 'light')); await page.reload(); await page.locator('.bd-grid, .bd-hello, .bd-slot').first().waitFor({ timeout: 30_000 }); await wait(1800);
      screenShot('screen-white-behind'); await app.evaluate(({ app: a, BrowserWindow }) => { a.focus({ steal: true }); BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/capture')).focus(); }); await wait(1200); screenShot('screen-white');
      await page.evaluate(() => localStorage.setItem('select.lamp', 'dark')); await page.reload(); await page.locator('.bd-grid, .bd-hello, .bd-slot').first().waitFor({ timeout: 30_000 }); await wait(900);
    }
    /* a narrow window: the phone's shape, all of it inside */
    const tn = Date.now();
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => !x.webContents.getURL().includes('#/capture')); if (b.isMaximized()) b.unmaximize(); b.setBounds({ x: 40, y: 60, width: 480, height: 700 }); });
    let slim = {};
    for (let i = 0; i < 50; i++) { slim = await page.evaluate(() => ({ w: innerWidth, phone: !!document.querySelector('.shell.is-phone'), bar: Math.round(document.querySelector('.pbar > *')?.getBoundingClientRect().x ?? -1) })); if (slim.w < 500 && slim.phone) break; await wait(100); }
    say(slim.w <= 480 && slim.phone && (!MAC || slim.bar >= 80), `window: made narrow, it has the phone's shape after ${Date.now() - tn} ms (${JSON.stringify(slim)})`);
    await wait(1200); screenShot('screen-narrow');
    const tq = Date.now();
    const gone = new Promise((ok) => { app.process().once('exit', () => ok(true)); setTimeout(() => ok(false), 20_000); });
    app.evaluate(({ app: a }) => a.quit()).catch(() => {});
    say(await gone, `window: Quit closes all of it, in ${((Date.now() - tq) / 1000).toFixed(1)} s`);
    say(await stopped(port), 'window: its server stopped');
  } catch (e) { say(false, `window: ${String(e?.message ?? e).split('\n').slice(0, 2).join(' ')}`); screenShot('window-stopped'); }
  await app.close().catch(() => {});
}

const jobs = [];
if (ONLY !== 'window') jobs.push(kept());
if (ONLY !== 'kept') jobs.push(onScreen());
await Promise.all(jobs);
if (errors.length) console.log(`     the pages said: ${[...new Set(errors)].slice(0, 6).join('\n       ')}`);
console.log(bad ? `${bad} wrong` : 'Select V4 works here');
process.exit(bad ? 1 : 0);
