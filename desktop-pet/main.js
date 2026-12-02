'use strict';

const {
  app, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, screen, nativeImage, shell
} = require('electron');
const path = require('path');
const fs = require('fs');

const WIN_H = 330;

let win = null;
let tray = null;
let quitting = false;
let interactive = false;
let trayShowsHidden = false;

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch (e) {
    return {};
  }
}

function saveSettings(patch) {
  const merged = Object.assign({}, loadSettings(), patch || {});
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  } catch (e) { /* settings are a convenience, never fatal */ }
  return merged;
}

function placeWindow() {
  if (!win) return;
  // 작업표시줄 전체 가로 폭을 쓰고, 높이는 말풍선+입력바가 들어가는 만큼만.
  const wa = screen.getPrimaryDisplay().workArea;
  win.setBounds({
    x: Math.round(wa.x),
    y: Math.round(wa.y + wa.height - WIN_H),
    width: Math.round(wa.width),
    height: WIN_H
  });
}

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: Math.round(wa.width),
    height: WIN_H,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    title: '픽셀펫챗',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  placeWindow();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setSkipTaskbar(true);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  const reveal = () => {
    if (!win || win.isDestroyed() || win.isVisible()) return;
    win.showInactive();
    win.setIgnoreMouseEvents(true, { forward: true });
    interactive = false;
  };
  win.once('ready-to-show', reveal);
  // 투명 창은 ready-to-show가 늦거나 생략될 수 있어 한 번 더 확인한다.
  win.webContents.once('did-finish-load', () => setTimeout(reveal, 350));

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
      updateTrayMenu();
    }
  });

  win.on('show', updateTrayMenu);
  win.on('hide', updateTrayMenu);
}

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function showWindow(focusInput) {
  if (!win) return;
  if (!win.isVisible()) win.showInactive();
  if (focusInput) {
    sendToRenderer('pet:focus-input');
  }
  updateTrayMenu(Date.now());
}

function updateTrayMenu() {
  if (!tray) return;
  const visible = win && win.isVisible();
  const menu = Menu.buildFromTemplate([
    { label: visible ? '숨기기' : '보이기', click: () => { visible ? win.hide() : showWindow(false); } },
    { label: '입력창 열기', click: () => showWindow(true) },
    { type: 'separator' },
    { label: '방 정보', click: () => { showWindow(false); sendToRenderer('pet:show-room'); } },
    { label: '캐릭터 바꾸기', click: () => { showWindow(false); sendToRenderer('pet:show-pets'); } },
    { type: 'separator' },
    { label: '종료', click: () => { quitting = true; app.quit(); } }
  ]);
  tray.setToolTip('픽셀펫챗 — 작업표시줄 위 픽셀 친구들');
  tray.setContextMenu(menu);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    image = nativeImage.createEmpty();
  }
  tray = new Tray(image.resize({ width: 16, height: 16 }));
  updateTrayMenu();
  tray.on('click', () => {
    if (win && win.isVisible()) {
      sendToRenderer('pet:focus-input');
    } else {
      showWindow(true);
    }
  });
}

app.requestSingleInstanceLock();
app.on('second-instance', () => showWindow(true));

app.whenReady().then(() => {
  createWindow();
  createTray();

  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (!win) return;
    if (!win.isVisible()) {
      showWindow(true);
    } else {
      sendToRenderer('pet:focus-input');
    }
  });

  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', (e) => {
  // Tray app: keep running until the tray "종료" item is used.
  if (quitting) app.quit();
});

// ---- renderer -> main ----------------------------------------------------

ipcMain.on('pet:interactive', (_e, value) => {
  const next = !!value;
  if (!win || interactive === next) return;
  interactive = next;
  win.setIgnoreMouseEvents(!next, { forward: true });
});

ipcMain.handle('pet:get-settings', () => loadSettings());
ipcMain.on('pet:save-settings', (_e, patch) => saveSettings(patch));
ipcMain.on('pet:incoming', () => {
  if (!win) return;
  if (!win.isVisible()) win.showInactive();
  if (!win.isFocused()) win.flashFrame(true);
});
ipcMain.on('pet:focus-done', () => {
  if (win) win.flashFrame(false);
});
ipcMain.on('pet:hide', () => { if (win) win.hide(); });
ipcMain.on('pet:quit', () => { quitting = true; app.quit(); });
ipcMain.on('pet:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url);
});
