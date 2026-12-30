# Select V4 for a Mac

The same app as the Windows download, made into one for the Mac on GitHub's own Macs (`.github/workflows/mac.yml`, started by hand).

- `build.sh` takes the app out of the Windows download, puts Electron's Mac window around it (one file for Apple's chip and Intel's), lays `over/` on it and makes `Select-V4-Mac.dmg`.
- `over/` is what a Mac needs otherwise: the window's buttons at the left, a menu, its icons, the names of the keys, folders opened in the Finder.
- `check.mjs` uses the app on a real Mac: every app opened, a backup from Windows brought in, the window, the menu, the Dock, the whole screen.
- `first.sh` opens the download as a person does, the first time included.

Electron is MIT licensed and comes from its own releases on GitHub; its version is in `electron.txt`.
