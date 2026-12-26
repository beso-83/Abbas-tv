'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');

let mainWindow;
let tray;
let isQuitting = false;
const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
const recordingFiles = new Map();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 940,
    height: 600,
    minWidth: 700,
    minHeight: 440,
    backgroundColor: '#101411',
    title: 'تلفاز عباس — Telvas Abbas',
    icon: path.join(__dirname, 'icons', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: false,
      preload: path.join(__dirname, 'preload.js'),
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('close', event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  createTray();
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icons', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('تلفاز عباس - Telvas Abbas');
  const menu = Menu.buildFromTemplate([
    {
      label: 'فتح تلفاز عباس',
      click: () => {
        if (!mainWindow) createWindow();
        mainWindow.show();
        mainWindow.focus();
      }
    },
    { type: 'separator' },
    {
      label: 'إغلاق التطبيق',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) createWindow();
    else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.setAppUserModelId('iq.telvasabbas.player');

function notifyRenderer(status, details = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('app:update-status', { status, ...details });
}

function configureUpdates() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => notifyRenderer('checking'));
  autoUpdater.on('update-available', info => notifyRenderer('available', { version: info.version }));
  autoUpdater.on('update-not-available', info => notifyRenderer('not-available', { version: info.version }));
  autoUpdater.on('download-progress', progress => notifyRenderer('progress', { percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', info => notifyRenderer('downloaded', { version: info.version }));
  autoUpdater.on('error', error => {
    console.error('Update check failed:', error);
    notifyRenderer('error');
  });

  ipcMain.handle('app:check-for-updates', async () => {
    if (!app.isPackaged) return { ok: false, status: 'development' };
    if (isPortable) return { ok: false, status: 'manual' };
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (error) {
      console.error('Update check failed:', error);
      return { ok: false, status: 'error' };
    }
  });

  ipcMain.handle('app:can-auto-update', () => app.isPackaged && !isPortable);

  ipcMain.handle('app:install-update', () => {
    if (!app.isPackaged || isPortable) return false;
    isQuitting = true;
    autoUpdater.quitAndInstall();
    return true;
  });

  ipcMain.handle('app:open-latest-download', () => {
    return shell.openExternal('https://github.com/beso-83/Abbas-tv/releases/latest/download/Telvas-Abbas-Portable.exe');
  });

  ipcMain.handle('app:set-window-size', (_event, size) => {
    if (!mainWindow || typeof size !== 'string') return false;
    const match = size.match(/^(\d+)x(\d+)$/);
    if (!match) return false;
    mainWindow.setSize(Number(match[1]), Number(match[2]), true);
    mainWindow.center();
    return true;
  });

  ipcMain.handle('app:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return mainWindow.isFullScreen();
  });

  ipcMain.handle('app:toggle-always-on-top', () => {
    if (!mainWindow) return false;
    mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop());
    return mainWindow.isAlwaysOnTop();
  });

  ipcMain.handle('app:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.handle('app:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('app:open-media-folder', () => {
    const folder = app.getPath('downloads');
    return shell.openPath(folder);
  });

  if (app.isPackaged && !isPortable) {
    setTimeout(() => autoUpdater.checkForUpdates().catch(error => {
      console.error('Automatic update check failed:', error);
    }), 5000);
  }
}

function configureRecordingFiles() {
  ipcMain.handle('record:start', (_event, requestedName) => {
    const safeName = String(requestedName || 'telvas-abbas-recording')
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 180);
    const downloadFolder = app.getPath('downloads');
    const filePath = path.join(downloadFolder, safeName);
    fs.mkdirSync(downloadFolder, { recursive: true });
    const stream = fs.createWriteStream(filePath, { flags: 'w' });
    const recordId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    recordingFiles.set(recordId, { stream, filePath });
    return { recordId, filePath };
  });

  ipcMain.handle('record:write', (_event, recordId, buffer) => {
    const record = recordingFiles.get(recordId);
    if (!record) return false;
    return new Promise((resolve, reject) => {
      record.stream.write(Buffer.from(buffer), error => error ? reject(error) : resolve(true));
    });
  });

  ipcMain.handle('record:stop', async (_event, recordId) => {
    const record = recordingFiles.get(recordId);
    if (!record) return null;
    await new Promise((resolve, reject) => {
      record.stream.end(error => error ? reject(error) : resolve());
    });
    recordingFiles.delete(recordId);
    return record.filePath;
  });
}

app.whenReady().then(() => {
  createWindow();
  configureUpdates();
  configureRecordingFiles();
});

app.on('window-all-closed', event => event.preventDefault());

app.on('activate', () => {
  if (!mainWindow) createWindow();
  else mainWindow.show();
});
