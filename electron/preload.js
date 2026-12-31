const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('velvetDesktop', {
  platform: process.platform,
  isDesktop: true,
});
