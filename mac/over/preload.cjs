/*
 * V2's window and Select's page (v2/PLAN.md Phase 10: a title bar of its own). The window has no
 * title bar of Windows': Select's own bar is its title bar, holding the path and search, and the
 * window's buttons (smaller, larger, close) are drawn over its right end. The page says which colours
 * the bar has (the lamp changes them), so the buttons wear them too; and the log line's little window
 * (Ctrl Alt Space, Phase 12) says when it is done; and Course Select asks for a session's note
 * window, kept on top (the notes plan's Phase 4); and the background sound says what it plays, for the
 * tray, which can stop it with the window closed (v3/next/PLAN.md Phase 35). Nothing else crosses.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('selectApp', {
  v2: true,
  /** On a Mac: the window's three buttons stand at the top left (kit/look/mac.js). */
  mac: process.platform === 'darwin',
  /** The bar's colours, for the window's buttons: { color, symbol } as #rrggbb. */
  overlay: (colors) => ipcRenderer.send('select:overlay', colors),
  /** The whole screen for Select, and back (F11 does the same). */
  fill: () => ipcRenderer.send('select:fill'),
  /** The log line's little window, let go (logged, or Esc). */
  hideCapture: () => ipcRenderer.send('select:capture-hide'),
  /** A session's notes beside its video (the notes plan's Phase 4): a small window kept on top. */
  noteWindow: (url) => ipcRenderer.send('select:note-window', url),
  /** The background sound, for the tray: { playing, what }; `what` empty while nothing is chosen. */
  sound: (now) => ipcRenderer.send('select:sound', now),
  /** The tray's press on it. */
  onSound: (then) => ipcRenderer.on('select:sound-press', () => then()),
  /** Everything brought over from Select V3 (V4; from-v3.cjs): whether it is here, brought, read a piece at a time, let go. */
  v3: {
    there: () => ipcRenderer.invoke('select:v3-there'),
    bring: () => ipcRenderer.invoke('select:v3-bring'),
    read: (at, size) => ipcRenderer.invoke('select:v3-read', at, size),
    done: () => ipcRenderer.send('select:v3-done'),
    onStep: (then) => ipcRenderer.on('select:v3-step', (_e, say) => then(say)),
  },
  /** Said by the page that reads V3's copy: { say } as it goes on, { failed } if it cannot. */
  handOver: (what) => ipcRenderer.send('select:hand-over', what),
});
