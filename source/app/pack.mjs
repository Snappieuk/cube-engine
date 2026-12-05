import { packager } from '@electron/packager';
const out = await packager({
  dir: 'app', name: 'Engine3', executableName: 'Engine3', platform: 'win32', arch: 'x64', electronVersion: '45.5.0',
  out: 'dist', overwrite: true, asar: false, icon: 'icon.ico', prune: false,
  appCopyright: 'Harry Smith', win32metadata: { CompanyName: 'Harry Smith', FileDescription: 'Engine³', ProductName: 'Engine³', InternalName: 'Engine3' },
});
console.log(out);
