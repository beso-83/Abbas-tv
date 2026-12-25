'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('abbasTVApp', {
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  canAutoUpdate: () => ipcRenderer.invoke('app:can-auto-update'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  openLatestDownload: () => ipcRenderer.invoke('app:open-latest-download'),
  setWindowSize: size => ipcRenderer.invoke('app:set-window-size', size),
  toggleFullscreen: () => ipcRenderer.invoke('app:toggle-fullscreen'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('app:toggle-always-on-top'),
  minimize: () => ipcRenderer.invoke('app:minimize'),
  quit: () => ipcRenderer.invoke('app:quit'),
  openMediaFolder: () => ipcRenderer.invoke('app:open-media-folder'),
  recordStart: name => ipcRenderer.invoke('record:start', name),
  recordWrite: (recordId, buffer) => ipcRenderer.invoke('record:write', recordId, buffer),
  recordStop: recordId => ipcRenderer.invoke('record:stop', recordId),
  onUpdateStatus: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('app:update-status', listener);
    return () => ipcRenderer.removeListener('app:update-status', listener);
  }
});
