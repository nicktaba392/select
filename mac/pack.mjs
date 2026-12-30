/* An empty Select V4.app for both kinds of Mac (Apple's chip and Intel's) by Electron's own packager; build.sh puts the app itself in it after,
   so that its gigabyte is not copied and compared twice. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const { VERSION, ELECTRON, HERE } = process.env;
const W = process.cwd();
const { packager } = createRequire(join(W, 'tools', 'package.json'))('@electron/packager');
mkdirSync('tiny', { recursive: true });
writeFileSync('tiny/package.json', JSON.stringify({ name: 'select-v4', productName: 'Select V4', version: VERSION, main: 'main.cjs' }));
writeFileSync('tiny/main.cjs', '');
const [made] = await packager({
  dir: 'tiny',
  name: 'Select V4',
  platform: 'darwin',
  arch: 'universal',
  electronVersion: ELECTRON,
  out: 'out',
  overwrite: true,
  asar: false,
  prune: false,
  quiet: true,
  icon: join(HERE, 'over', 'mac', 'Select.icns'),
  appVersion: VERSION,
  buildVersion: VERSION,
  appBundleId: 'app.select.v4',
  appCategoryType: 'public.app-category.productivity',
  appCopyright: 'Select',
  darwinDarkModeSupport: true,
  extendInfo: {
    /* its reminders come on time with its window closed */
    LSAppNapIsDisabled: true,
    NSCameraUsageDescription: 'To read a barcode or take a picture, when you ask for it. Nothing leaves this Mac.',
    NSMicrophoneUsageDescription: 'To write down what you say, when you ask for it. Nothing leaves this Mac.',
    NSLocalNetworkUsageDescription: 'So that your phone can open Select from this Mac, over your own Wi-Fi.',
  },
});
console.log(made);
