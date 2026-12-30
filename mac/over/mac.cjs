/*
 * The menu at the top of a Mac's screen (30 December 2026). Windows' Select has none; on a Mac an app without one has no keys for copy, paste, undo and
 * quit, so it has the usual ones, and a few places of Select's own. A key Select's pages answer themselves (⌘K, ⌘Z on a list) stays theirs: the page is
 * asked first, the menu after.
 */
const { app, Menu } = require('electron');

function macMenu({ capture, lineKeys, open, reload }) {
  const name = 'Select V4';
  app.setAboutPanelOptions({
    applicationName: name,
    applicationVersion: app.getVersion(),
    version: '',
    copyright: 'One app for a whole life. Everything stays on this Mac.',
  });
  const line = { type: 'separator' };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: name,
        submenu: [
          { role: 'about', label: `About ${name}` },
          line,
          { label: 'Settings…', accelerator: 'Command+,', click: () => open('#/settings') },
          line,
          { role: 'hide', label: `Hide ${name}` },
          { role: 'hideOthers' },
          { role: 'unhide' },
          line,
          { role: 'quit', label: `Quit ${name}` },
        ],
      },
      {
        label: 'File',
        submenu: [
          { label: 'Log anything', accelerator: lineKeys, click: () => capture() },
          { label: 'Backups…', click: () => open('#/backups') },
          line,
          { role: 'close' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { label: 'Today', click: () => open('#/') },
          { label: 'Read this page again', accelerator: 'Command+R', click: () => reload() },
          line,
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          { label: 'The guide to Select', click: () => open('/guide.pdf') },
          { label: 'What is new in Select V4', click: () => open('/new/') },
        ],
      },
    ]),
  );
  /* the Dock icon's own menu: a line logged without opening Select */
  app.dock?.setMenu(Menu.buildFromTemplate([{ label: 'Log anything', click: () => capture() }]));
}
module.exports = { macMenu };
