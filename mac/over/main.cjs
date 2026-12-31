/*
 * Select, as an app of its own: V2, built beside V1 (v2/PLAN.md, Phase 1).
 *
 * Made from scripts/v1/app/main.cjs, and different from it in four things only, so that V2 never
 * meets V1 or what you keep in it:
 *   - its address is http://127.0.0.1:9700/ (V1's is 5600, the Select you run from its folder 9500);
 *   - what it keeps is in its own place on this computer, %APPDATA%\Select V4 (V1's is
 *     %APPDATA%\Select), never in the app's folder;
 *   - Windows knows it as an app of its own (its taskbar button, its pin), so V1 and V2 can be open
 *     at once, each one at a time;
 *   - its window's title says V2.
 * And one thing of V2's own (Phase 10): Windows' title bar gives way to Select's bar, which holds the
 * path and search; the window's buttons are drawn over the bar's right end, in the bar's colours
 * (preload.cjs passes them, as the lamp changes).
 * And Phase 12's: Ctrl Alt Space opens the log line over whatever you are doing (decision 11), and
 * closing the window leaves Select in the tray, so its reminders still come (decision 12): Quit, in
 * the tray's menu, stops its server. A check of the app (SELECT_CHECK_DATA) closes as before.
 * Closing the window stops its server (before Phase 12, and in a check). SELECT_HIDDEN=1 opens it with no window on the screen, for a
 * check of the real app before anything of yours is in it.
 * And Phase 15's: the window is never smaller than 360 by 600, snaps to half a screen as any window
 * does, and opens where you left it, its size and place kept in window.json beside what you keep (on
 * a screen that is still there; else maximised, as on the first day).
 * And on a Mac (30 December 2026: "put a version on GitHub that works on MacBook"), the same app with what a Mac does its own way: the
 * window's three buttons at the top left, a menu at the top of the screen (mac.cjs; without it copy and paste have no keys), its icon in the
 * Dock and by the clock, what it keeps in ~/Library/Application Support/Select V4, and no update from a file: a newer one is dragged over it.
 */
const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeTheme,
  screen,
  session,
  shell,
  Tray,
} = require('electron');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { putAside } = require('./put-aside.cjs');
const { fromV3 } = require('./from-v3.cjs');

/* a Mac does some things its own way; everything else is the same on both */
const MAC = process.platform === 'darwin';
/* the keys that open the log line from any program: on a Mac, Ctrl Alt Space changes the keyboard's language */
const LINE_KEYS = MAC ? 'Shift+Command+Space' : 'Control+Alt+Space';
const LINE_SAID = MAC ? '⇧⌘Space' : 'Ctrl Alt Space';

/* the address never changes: what you keep belongs to it (a check of the app runs on its own) */
const PORT = Number(process.env.SELECT_CHECK_PORT) || 9700;
const HOME = `http://127.0.0.1:${PORT}/`;
/* a check of the app (scripts/v1/check.mjs): its own data, no window on the screen, files kept */
const CHECK = process.env.SELECT_CHECK_DATA;
/* carried along (Select V4 Portable, 28 December 2026: "i can use it on any computer"): with a folder "Your things" beside Select.exe, everything it
   keeps is in there, so it goes where the folder goes and leaves nothing on a computer it was only opened on. Without that folder, this computer's own
   place, as always */
const BESIDE = path.join(path.dirname(process.execPath), 'Your things');
const CARRIED = !CHECK && existsSync(BESIDE);
/* V2's own place, never V1's: set before anything opens, the single-window lock included */
app.setPath(
  'userData',
  CHECK || (CARRIED ? BESIDE : path.join(app.getPath('appData'), 'Select V4')),
);
/* whose server answers: two Selects with a place each (one installed, one carried) work from the same address, one at a time */
const PLACE = createHash('sha256')
  .update(app.getPath('userData').toLowerCase())
  .digest('hex')
  .slice(0, 12);
const PICTURES = CHECK
  ? path.join(CHECK, 'pictures')
  : CARRIED
    ? path.join(BESIDE, 'Pictures')
    : path.join(app.getPath('pictures'), 'Select V4');
const HIDDEN = !!CHECK || process.env.SELECT_HIDDEN === '1';

/* (Windows' own; a Mac has no such thing) */
if (!MAC) app.setAppUserModelId('Select.V4');
/* Select.exe --quit: the Select already open is asked to quit as its tray's Quit Select does, its
   server stopped and everything written (for the installer, an update and the build, 14 December
   2026); with none open, there is nothing to do */
const QUIT = process.argv.includes('--quit');
if (!app.requestSingleInstanceLock() || QUIT) {
  app.quit();
} else {
  let server = null;
  let win = null;
  let quitting = false;
  let opened = false;
  let capture = null;
  /* a session's notes beside its video (v2/notes/PLAN.md Phase 4): a small window kept on top */
  let notes = null;
  let tray = null;
  /* the tray keeps Select open when its window closes; a check closes it whole, as before */
  const TRAY = !CHECK && !HIDDEN;
  const PRELOAD = path.join(__dirname, 'preload.cjs');

  const logFile = () => path.join(app.getPath('userData'), 'select.log');
  /* the log never grows for ever: past a megabyte, the one before is kept beside it, and no more */
  try {
    if (statSync(logFile()).size > 1_000_000) renameSync(logFile(), `${logFile()}.old`);
  } catch {
    /* none yet */
  }
  const log = (line) => {
    try {
      appendFileSync(logFile(), `${new Date().toISOString()} ${line}\n`);
    } catch {
      /* nowhere to write: carry on */
    }
  };

  /* something of the window's own went wrong: written down, and said once in plain words (never
     Electron's box of code); what is kept is in its own files, and nothing of it is touched here */
  let toldWrong = false;
  process.on('uncaughtException', (e) => {
    log(`! the window's own error: ${e?.stack ?? e}`);
    if (toldWrong || HIDDEN) return;
    toldWrong = true;
    dialog.showErrorBox(
      'Something went wrong in Select',
      `What you keep is safe. If Select does not answer, quit it from its icon by the clock and open it again.\n\n(${logFile()})`,
    );
  });

  /* what may be handed to Windows to open: the web, a letter, a call or a message. A link can come with
     something brought in (a note, a recipe, a file), so nothing else is, a program or a file least */
  const OUTSIDE = /^(https?|mailto|tel|sms|tg):/i;
  const openOutside = (url) => {
    if (OUTSIDE.test(url)) void shell.openExternal(url);
    else log(`a link not opened: ${String(url).slice(0, 40)}`);
  };

  /* a page that crashed (memory, a graphics driver) comes back by itself; twice in a minute, Select says
     so and asks, rather than a blank window */
  function keepAlive(w, name) {
    let last = 0;
    w.webContents.on('render-process-gone', (_e, d) => {
      log(`! ${name}: its page stopped (${d.reason}, ${d.exitCode})`);
      if (quitting || d.reason === 'clean-exit' || w.isDestroyed()) return;
      if (Date.now() - last > 60_000) {
        last = Date.now();
        w.webContents.reload();
        return;
      }
      if (HIDDEN) return;
      const pick = dialog.showMessageBoxSync(w, {
        type: 'warning',
        title: 'Select V4',
        message: 'This page of Select stopped twice in a minute.',
        detail: `What you keep is safe. Try once more, or quit Select and open it again.\n\n(${logFile()})`,
        buttons: ['Try again', 'Quit Select'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (pick === 1) {
        quitting = true;
        app.quit();
      } else w.webContents.reload();
    });
    /* the server a moment away (it is starting again): tried again, never Chromium's error page */
    let tries = 0;
    w.webContents.on('did-fail-load', (_e, code, _why, url, main) => {
      if (!main || code === -3 || quitting || !url.startsWith(HOME) || tries >= 20) return;
      tries++;
      setTimeout(() => {
        if (!w.isDestroyed() && !quitting) void w.loadURL(url);
      }, 700);
    });
    w.webContents.on('did-finish-load', () => (tries = 0));
    /* whichever window it is, only Select's own pages open in it */
    w.webContents.on('will-navigate', (e, url) => {
      if (url.startsWith(HOME)) return;
      e.preventDefault();
      openOutside(url);
    });
  }

  let lastRestart = 0;
  function startServer() {
    const serve = path.join(__dirname, 'select', 'scripts', 'serve.mjs');
    const hub = path.join(app.getPath('userData'), 'finance');
    mkdirSync(hub, { recursive: true });
    /* (on a Mac by the app's helper: by the app itself, the server would stand in the Dock as a program of its own) */
    server = spawn((MAC && process.helperExecPath) || process.execPath, [serve, String(PORT)], {
      cwd: path.join(__dirname, 'select'),
      env: {
        ...process.env,
        /* Electron as plain Node, for Select's server */
        ELECTRON_RUN_AS_NODE: '1',
        SELECT_APP: '1',
        SELECT_FINANCE_HUB: hub,
        /* your phone's link (Phase 19): its hub beside what V2 keeps, never V1's */
        SELECT_HUB: path.join(app.getPath('userData'), 'hub'),
        /* Spiritual Select's library (v2/spiritual/PLAN.md, Phase 2): beside what V2 keeps */
        SELECT_SPIRITUAL: path.join(app.getPath('userData'), 'spiritual'),
        /* the originals of the pictures you drop into Presence: in your Pictures folder (a check's
           in its own data), never in what V1 keeps */
        SELECT_PICTURES: PICTURES,
        SELECT_PLACE: PLACE,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    server.stdout.on('data', (d) => log(String(d).trim()));
    server.stderr.on('data', (d) => log(`! ${String(d).trim()}`));
    server.on('exit', (code) => {
      log(`the server stopped (${code})`);
      server = null;
      if (quitting) return;
      /* stopped unexpectedly: started again at once (the window reads from it again), and only
         if it stops again within a minute are you told */
      if (Date.now() - lastRestart > 60_000) {
        lastRestart = Date.now();
        log('the server started again');
        startServer();
        void serverReady().then((up) => {
          if (up && win && !win.isDestroyed()) win.webContents.reload();
        });
        return;
      }
      if (win && !win.isDestroyed())
        dialog.showErrorBox(
          'Select stopped',
          `Part of Select stopped and did not start again. What you keep is safe: quit Select from its icon by the clock, and open it again.\n\n(${logFile()})`,
        );
    });
  }

  /* what answers at Select's address says of itself; null, nothing does */
  const whoAnswers = () =>
    new Promise((ok) => {
      const req = http.get(`${HOME}__select`, (res) => {
        let said = '';
        res.on('data', (d) => (said += d));
        res.on('end', () => {
          if (res.statusCode !== 200) return ok(null);
          try {
            ok(JSON.parse(said));
          } catch {
            ok({});
          }
        });
      });
      req.on('error', () => ok(null));
      req.setTimeout(800, () => {
        req.destroy();
        ok(null);
      });
    });
  const answers = async () => !!(await whoAnswers());

  async function serverReady() {
    for (let i = 0; i < 150; i++) {
      if (await answers()) return true;
      if (!server) return false;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return false;
  }

  /* the window's size and place, kept between runs (Phase 15) */
  const placeFile = () => path.join(app.getPath('userData'), 'window.json');
  /* the bar's colours as Select last said them, kept with the place: the window opens in them, night at
     first, and never flashes light before a dark page */
  const NIGHT = { color: '#060607', symbol: '#f5f5f6' };
  /* Select's bar is as high as its row of pages (shell/src/frame); the buttons stand on it with nothing behind them, so its glow runs on */
  const BAR = 56;
  const CLEAR = '#00000000';
  let bar = NIGHT;
  function readBar() {
    try {
      const { bar: b } = JSON.parse(readFileSync(placeFile(), 'utf8'));
      return /^#[0-9a-f]{6}$/i.test(b?.color) && /^#[0-9a-f]{6}$/i.test(b?.symbol) ? b : NIGHT;
    } catch {
      return NIGHT;
    }
  }
  function readPlace() {
    try {
      const p = JSON.parse(readFileSync(placeFile(), 'utf8'));
      if (![p.x, p.y, p.width, p.height].every(Number.isFinite)) return null;
      /* only on a screen that is still there, and at least partly on it */
      const area = screen.getDisplayMatching(p).workArea;
      const seen =
        p.x < area.x + area.width - 80 &&
        p.x + p.width > area.x + 80 &&
        p.y < area.y + area.height - 40 &&
        p.y >= area.y - 20;
      return seen ? p : null;
    } catch {
      return null;
    }
  }
  let placeTimer = null;
  function keepPlace() {
    if (!win || win.isDestroyed() || CHECK || win.isMinimized()) return;
    try {
      const b = win.getNormalBounds();
      writeFileSync(placeFile(), JSON.stringify({ ...b, maximized: win.isMaximized(), bar }));
    } catch {
      /* kept next time */
    }
  }
  const keepPlaceSoon = () => {
    clearTimeout(placeTimer);
    placeTimer = setTimeout(keepPlace, 600);
  };

  /* a Mac draws the window's three buttons, the menu under a right press and its questions dark or light: as Select is, not as the Mac is (its
     buttons could hardly be seen on the black while another program was in front) */
  const asLamp = (color) => {
    if (!MAC) return;
    const n = parseInt(color.slice(1), 16);
    const light = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
    nativeTheme.themeSource = light < 128 ? 'dark' : 'light';
  };

  /** The guide's own address (scripts/serve.mjs), which Select's links open. */
  const isGuide = (url) => url.startsWith(`${HOME}guide.pdf`);
  /** And that of the page that says what is new (scripts/serve.mjs, /new/). */
  const isNews = (url) => url.startsWith(`${HOME}new/`);

  /** The whole screen for Select, and back to the window it was. */
  const fillScreen = () => {
    if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
  };
  ipcMain.on('select:fill', fillScreen);

  function openWindow() {
    const place = CHECK ? null : readPlace();
    bar = CHECK ? NIGHT : readBar();
    asLamp(bar.color);
    win = new BrowserWindow({
      width: place?.width ?? 1440,
      height: place?.height ?? 900,
      ...(place ? { x: place.x, y: place.y } : {}),
      minWidth: 360,
      minHeight: 600,
      title: 'Select V4',
      icon: path.join(__dirname, 'Select.ico'),
      backgroundColor: bar.color,
      show: false,
      autoHideMenuBar: true,
      /* Select's bar is the title bar: the window's buttons over its right end, as tall as it; on a Mac at the
         top left, over the bar of pages, which begins under them (kit/look/mac.js and look.css) */
      titleBarStyle: 'hidden',
      ...(MAC
        ? { titleBarOverlay: { height: BAR }, trafficLightPosition: { x: 19, y: 21 } }
        : { titleBarOverlay: { color: CLEAR, symbolColor: bar.symbol, height: BAR } }),
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        spellcheck: true,
        preload: path.join(__dirname, 'preload.cjs'),
        /* each app's code is kept made ready from the first time it is opened, not from the third
           (25 December 2026: the server lets it be kept, scripts/serve.mjs) */
        v8CacheOptions: 'bypassHeatCheck',
      },
    });
    keepAlive(win, 'the window');
    win.once('ready-to-show', () => {
      if (HIDDEN) return;
      if (!place || place.maximized) win.maximize();
      win.show();
    });
    for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) win.on(ev, keepPlaceSoon);
    win.on('close', keepPlace);
    /* the page names itself Select; the window says which Select it is */
    win.on('page-title-updated', (e, title) => {
      e.preventDefault();
      win.setTitle(/\bV4\b/.test(title) ? title : `${title} V4`);
    });
    /* a file Select hands you (a backup) is saved where you say; a check keeps it in its folder */
    if (CHECK)
      win.webContents.session.on('will-download', (_e, item) => {
        mkdirSync(path.join(CHECK, 'downloads'), { recursive: true });
        item.setSavePath(path.join(CHECK, 'downloads', item.getFilename()));
      });
    /* Select's own pages open in Select's windows; anything else in your browser */
    win.webContents.setWindowOpenHandler(({ url }) => {
      /* the guide in a window of its own, which reads a PDF (a plain one shows it empty) */
      if (isGuide(url))
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1080,
            height: 900,
            title: 'The guide to Select',
            icon: path.join(__dirname, 'Select.ico'),
            backgroundColor: bar.color,
            autoHideMenuBar: true,
            webPreferences: { contextIsolation: true, sandbox: true, plugins: true },
          },
        };
      if (isNews(url))
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1500,
            height: 940,
            title: 'What is new in Select V4',
            icon: path.join(__dirname, 'Select.ico'),
            backgroundColor: '#060607',
            autoHideMenuBar: true,
            webPreferences: { contextIsolation: true, sandbox: true },
          },
        };
      if (url.startsWith(HOME)) return { action: 'allow' };
      openOutside(url);
      return { action: 'deny' };
    });
    win.webContents.on('did-create-window', (child, { url }) => {
      /* named for what it is, not for its file */
      if (isGuide(url)) child.on('page-title-updated', (e) => e.preventDefault());
    });
    /* F5 and Ctrl+R read Select again, as a browser does (its menu is gone, and with it the keys) */
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return;
      const key = input.key.toLowerCase();
      if (key === 'f5' || ((input.control || input.meta) && key === 'r' && !input.alt)) {
        e.preventDefault();
        win.webContents.reload();
      }
      /* the whole screen for Select, Windows' own bar put away, and back (V4) */
      if (key === 'f11') {
        e.preventDefault();
        fillScreen();
      }
    });
    void win.loadURL(HOME);
    /* closed, Select waits in the tray, its reminders still coming (decision 12) */
    win.on('close', (e) => {
      if (quitting || !TRAY) return;
      e.preventDefault();
      /* a Mac leaves an empty black screen where a window over the whole of it was hidden: back to a window first */
      if (MAC && win.isFullScreen()) {
        win.once('leave-full-screen', () => {
          if (!quitting && win && !win.isDestroyed()) win.hide();
        });
        win.setFullScreen(false);
        return;
      }
      win.hide();
    });
  }

  const showWindow = () => {
    if (!win || win.isDestroyed()) return openWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  };

  /* the log line over whatever you are doing (decision 11): a small window of its own, on the screen
     the pointer is on, a third of the way down; gone when it loses the focus or has logged */
  function openCapture() {
    if (!capture || capture.isDestroyed()) {
      capture = new BrowserWindow({
        width: 640,
        height: 236,
        frame: false,
        resizable: false,
        movable: true,
        minimizable: false,
        maximizable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        /* on a Mac a panel: over a program that has the whole screen too */
        ...(MAC ? { type: 'panel' } : {}),
        show: false,
        backgroundColor: bar.color,
        title: 'Log anything · Select V4',
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          spellcheck: true,
          preload: PRELOAD,
        },
      });
      if (MAC)
        capture.setVisibleOnAllWorkspaces(true, {
          visibleOnFullScreen: true,
          skipTransformProcessType: true,
        });
      keepAlive(capture, 'the log line');
      capture.webContents.setWindowOpenHandler(({ url }) => {
        if (!url.startsWith(HOME)) openOutside(url);
        return { action: 'deny' };
      });
      void capture.loadURL(`${HOME}#/capture`);
      capture.on('blur', () => {
        if (capture && !capture.isDestroyed()) capture.hide();
      });
    }
    const at = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    capture.setPosition(
      Math.round(at.x + (at.width - 640) / 2),
      Math.round(at.y + at.height / 3 - 118),
    );
    capture.show();
    capture.focus();
  }

  /* Notes beside the video (v2/notes/PLAN.md Phase 4): Course Select's note window for one session,
     a small window of its own kept over whatever plays the video; only Select's own pages open in it */
  ipcMain.on('select:note-window', (_e, url) => {
    if (typeof url !== 'string' || !url.startsWith(HOME)) return;
    if (!notes || notes.isDestroyed()) {
      const at = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      notes = new BrowserWindow({
        width: 400,
        height: 560,
        x: Math.round(at.x + at.width - 424),
        y: Math.round(at.y + 24),
        minWidth: 300,
        minHeight: 320,
        alwaysOnTop: true,
        autoHideMenuBar: true,
        title: 'Notes · Select V4',
        icon: path.join(__dirname, 'Select.ico'),
        backgroundColor: bar.color,
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          spellcheck: true,
          preload: PRELOAD,
        },
      });
      keepAlive(notes, 'the note window');
      notes.webContents.setWindowOpenHandler(({ url: to }) => {
        if (!to.startsWith(HOME)) openOutside(to);
        return { action: 'deny' };
      });
      notes.on('page-title-updated', (e, title) => {
        e.preventDefault();
        notes.setTitle(`${title} · Select V4`);
      });
    }
    void notes.loadURL(url);
    notes.show();
    notes.focus();
  });

  ipcMain.on('select:capture-hide', (e) => {
    if (capture && !capture.isDestroyed() && e.sender === capture.webContents) capture.hide();
  });

  /* a newer Select V4 you were given: its installer run, and this Select closed so it can be replaced;
     your things stay where they are */
  async function updateFromFile() {
    const got = await dialog.showOpenDialog({
      title: 'Update Select V4 from a file',
      buttonLabel: 'Update',
      properties: ['openFile'],
      filters: [{ name: "Select V4's installer", extensions: ['cmd'] }],
    });
    const file = got.canceled ? null : got.filePaths[0];
    if (!file || !/Install Select V4\.cmd$/i.test(file)) return;
    spawn('cmd.exe', ['/c', 'start', '""', file], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    }).unref();
    quitting = true;
    app.quit();
  }

  /* the background sound (v3/next/PLAN.md Phase 35) goes on with the window closed: the tray says what plays,
     and stops it, or plays it again */
  let sound = { playing: false, what: '' };
  ipcMain.on('select:sound', (e, now) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents || !now) return;
    sound = { playing: now.playing === true, what: String(now.what ?? '').slice(0, 90) };
    trayMenu();
  });
  const soundPress = () => {
    if (win && !win.isDestroyed()) win.webContents.send('select:sound-press');
  };

  function makeTray() {
    if (!TRAY || tray) return;
    /* a Mac's is a plain shape, which it draws dark or light itself (…Template) */
    tray = new Tray(path.join(__dirname, ...(MAC ? ['mac', 'trayTemplate.png'] : ['Select.ico'])));
    trayMenu();
    tray.on('click', showWindow);
  }
  function trayMenu() {
    if (!tray || tray.isDestroyed()) return;
    tray.setToolTip(sound.playing ? `Select V4, playing: ${sound.what}` : 'Select V4');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Select', click: showWindow },
        { label: `Log anything (${LINE_SAID})`, click: openCapture },
        ...(sound.what
          ? [{ label: sound.playing ? 'Stop the sound' : 'Play the sound', click: soundPress }]
          : []),
        { type: 'separator' },
        /* updates by a file you choose (Phase 20, decision 15): nothing checks the internet. On a Mac the newer
           one is dragged over this one in Applications */
        ...(MAC
          ? []
          : [
              { label: 'Update from a file…', click: () => void updateFromFile() },
              { type: 'separator' },
            ]),
        {
          label: 'Quit Select',
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ]),
    );
  }

  /* everything from Select V3, at one press (from-v3.cjs) */
  const makeFromV3 = () =>
    fromV3({
      home: HOME,
      log,
      pictures: PICTURES,
      /* its server started again, once a file it reads was put there */
      restartServer: async () => {
        lastRestart = 0;
        const was = server;
        if (was) {
          const gone = new Promise((ok) => was.once('exit', ok));
          was.kill();
          await gone;
        }
        await new Promise((ok) => setTimeout(ok, 200));
        await serverReady();
      },
    });

  /* the bar's colours, from Select's page, for the window's buttons (only its own page's word) */
  const HEX = /^#[0-9a-f]{6}$/i;
  ipcMain.on('select:overlay', (e, c) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return;
    if (!c || !HEX.test(String(c.color)) || !HEX.test(String(c.symbol))) return;
    try {
      /* (a Mac's three buttons have colours of their own) */
      if (!MAC) win.setTitleBarOverlay({ color: CLEAR, symbolColor: c.symbol, height: BAR });
      win.setBackgroundColor(c.color);
      asLamp(c.color);
      bar = { color: c.color, symbol: c.symbol };
      keepPlaceSoon();
    } catch {
      /* a system without the overlay: its own title bar stays */
    }
  });

  app.on('second-instance', (_e, argv) => {
    if (argv.includes('--quit')) {
      quitting = true;
      app.quit();
      return;
    }
    showWindow();
  });

  /** The build's offline copy, as V2 last ran it, kept beside its data. */
  async function freshCode() {
    let now = '';
    try {
      now = JSON.parse(
        readFileSync(path.join(__dirname, 'select', 'shell', 'dist', 'offline.json'), 'utf8'),
      ).version;
    } catch {
      return;
    }
    const mark = path.join(app.getPath('userData'), 'code-version.txt');
    let was = '';
    try {
      was = readFileSync(mark, 'utf8').trim();
    } catch {
      /* the first start, or one from before this was kept */
    }
    if (was === now) return;
    try {
      await session.defaultSession.clearStorageData({
        storages: ['serviceworkers', 'cachestorage'],
      });
      writeFileSync(mark, now);
      log(`a new build (${now}): the stored code of the one before let go`);
    } catch (e) {
      log(`the stored code could not be let go: ${e}`);
    }
  }

  /* the server first, before any of the window's own processes: started beside them it took hold of a
     page's line to the window (on Windows a program started takes every handle open to it at that
     moment), so a page that stopped was never told of, and never came back (found 17 December 2026) */
  startServer();

  app.whenReady().then(async () => {
    /* what a page may ask of this computer (Phase 20's security review): notifications, the
       clipboard, full screen for a video and the like; never where you are, nor a device's ports */
    const REFUSED = new Set([
      'geolocation',
      'midi',
      'midiSysex',
      'hid',
      'serial',
      'usb',
      'idle-detection',
      'window-management',
    ]);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) =>
      done(!REFUSED.has(permission)),
    );
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => !REFUSED.has(permission));
    if (MAC) {
      const open = (address) => {
        showWindow();
        const at = JSON.stringify(address);
        void win.webContents
          .executeJavaScript(address[0] === '#' ? `location.hash = ${at}` : `void window.open(${at})`)
          .catch(() => undefined);
      };
      require('./mac.cjs').macMenu({
        capture: openCapture,
        lineKeys: LINE_KEYS,
        open: (address) => opened && open(address),
        reload: () => win && !win.isDestroyed() && win.webContents.reload(),
      });
    } else Menu.setApplicationMenu(null);
    /* a new version: everything you keep is copied aside before any page of it runs */
    await putAside({
      home: app.getPath('userData'),
      version: app.getVersion(),
      log,
      hidden: HIDDEN,
    });
    /* a new V2 (its build's offline copy another): the copies an older one kept are let go before
       its window opens, so the new code is what runs at once (an older script kept by the old
       worker once left Spiritual Select's page blank). Only the stored code: never your data */
    await freshCode();
    if (!(await serverReady())) {
      dialog.showErrorBox(
        'Select could not start',
        `Another program on this computer may be using the place Select works from (port ${PORT}). Close that program, or start the computer again, and open Select once more. What you keep is safe.\n\n(${logFile()})`,
      );
      quitting = true;
      server?.kill();
      app.quit();
      return;
    }
    /* another Select V4 is open here, with a place of its own: one at a time */
    const who = await whoAnswers();
    if (who?.place && who.place !== PLACE) {
      if (!HIDDEN)
        dialog.showMessageBoxSync({
          type: 'info',
          title: 'Select V4',
          message: 'Another Select V4 is open on this computer.',
          detail:
            'Quit it from its icon by the clock (a right click, Quit Select), then open this one. Each keeps its own things.',
        });
      log('another Select V4 is open here: this one closes');
      quitting = true;
      server?.kill();
      app.quit();
      return;
    }
    makeFromV3();
    opened = true;
    openWindow();
    makeTray();
    if (!CHECK && !globalShortcut.register(LINE_KEYS, openCapture))
      log(`${LINE_SAID} is taken by another program: the log line opens from the tray`);
  });
  /* its icon in a Mac's Dock pressed, with its window closed: the window again */
  if (MAC)
    app.on('activate', () => {
      if (opened && !HIDDEN) showWindow();
    });

  /* with the tray, closing the window is not quitting */
  app.on('window-all-closed', () => {
    /* the small one of a new version's first start is not Select's window */
    if (!opened) return;
    if (!TRAY || quitting) app.quit();
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    server?.kill();
  });
}
