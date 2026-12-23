const { app, BrowserWindow, ipcMain, powerSaveBlocker, shell } = require('electron');
const path = require('path');
const { LocalSyncServer } = require('./syncServer.cjs');

let mainWindow = null;
let powerSaveId = null;

const syncServer = new LocalSyncServer((merged) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('sync:remoteMerged', merged);
  }
});

// Single-instance lock so user doesn't accidentally run duplicate timers
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 420,
    minHeight: 580,
    show: true,
    backgroundColor: '#f3f5fc',
    autoHideMenuBar: true,
    title: 'TUS Kronometre',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // Prevents timer drift when minimized
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true);
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(false);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('sync:start', (_e, pin) => syncServer.start(pin));
ipcMain.handle('sync:stop', () => syncServer.stop());
ipcMain.handle('sync:status', () => syncServer.getStatus());
ipcMain.on('sync:pushState', (_e, state) => syncServer.setState(state));

ipcMain.on('power:keepAwake', (_e, enable) => {
  if (enable) {
    if (powerSaveId === null || !powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveId = powerSaveBlocker.start('prevent-display-sleep');
    }
  } else if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId);
    powerSaveId = null;
  }
});

app.whenReady().then(() => {
  createWindow();
  // Auto-start local LAN sync server on PC startup so Android syncs seamlessly without manual toggle
  syncServer.start('4873').catch(() => {});
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', async () => {
  if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId);
  }
  await syncServer.stop();
  if (process.platform !== 'darwin') app.quit();
});
