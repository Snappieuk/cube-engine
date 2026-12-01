import { packager } from '@electron/packager';
const out = await packager({
  dir: 'app', name: 'Cube Engine', executableName: 'Cube Engine', platform: 'win32', arch: 'x64', electronVersion: '45.5.0',
  out: 'dist', overwrite: true, asar: false, icon: 'icon.ico', prune: false,
  appCopyright: 'Harry Smith', win32metadata: { CompanyName: 'Harry Smith', FileDescription: 'Cube Engine', ProductName: 'Cube Engine', InternalName: 'Cube Engine' },
});
console.log(out);
