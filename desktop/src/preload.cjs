const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('studioDesktop', {
  isDesktopApp: true,
  platform: process.platform,
});
