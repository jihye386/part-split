'use strict';

const {
  app, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, screen, nativeImage, shell
} = require('electron');
const path = require('path');
const fs = require('fs');

const WIN_H = 420;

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

/* ---- 모니터(디스플레이) ----
   듀얼 모니터에서 캐릭터를 어느 화면에 띄울지 고를 수 있다.
   선택한 displayId는 settings.json에 남겨 다음 실행에도 그 모니터에 뜬다. */

function displayList() {
  const primary = screen.getPrimaryDisplay();
  // 왼쪽 → 오른쪽, 위 → 아래 순서로 "모니터 1, 2, ..."를 정해 순환이 예측 가능하게.
  return screen.getAllDisplays()
    .slice()
    .sort((a, b) => (a.bounds.x - b.bounds.x) || (a.bounds.y - b.bounds.y))
    .map((d, i) => ({
      id: d.id,
      index: i + 1,
      label: (d.label && String(d.label).trim()) || ('모니터 ' + (i + 1)),
      width: d.bounds.width,
      height: d.bounds.height,
      primary: !!primary && String(primary.id) === String(d.id),
      workArea: d.workArea
    }));
}

function findDisplay(id) {
  if (id === undefined || id === null) return null;
  return displayList().find((d) => String(d.id) === String(id)) || null;
}

// 저장된 모니터가 없거나 이미 분리됐으면 주 모니터로 폴백.
function targetDisplay() {
  const list = displayList();
  const saved = findDisplay(loadSettings().displayId);
  return saved || list.find((d) => d.primary) || list[0] || null;
}

function displayInfo() {
  const list = displayList();
  const cur = targetDisplay();
  const ci = cur ? list.findIndex((d) => String(d.id) === String(cur.id)) : 0;
  const next = list.length ? list[(Math.max(0, ci) + 1) % list.length] : null;
  const pick = (d) => d && ({ id: d.id, index: d.index, label: d.label, width: d.width, height: d.height, primary: d.primary });
  return {
    count: list.length,
    canMove: list.length > 1,
    current: pick(cur),
    next: pick(next),
    displays: list.map(pick)
  };
}

function placeWindow() {
  if (!win) return;
  // 고른 모니터의 작업표시줄 전체 가로 폭을 쓰고, 높이는 말풍선+입력바가 들어가는 만큼만.
  const d = targetDisplay();
  const wa = d ? d.workArea : screen.getPrimaryDisplay().workArea;
  win.setBounds({
    x: Math.round(wa.x),
    y: Math.round(wa.y + wa.height - WIN_H),
    width: Math.round(wa.width),
    height: WIN_H
  });
}

function moveToDisplay(display) {
  if (!win || !display) return { ok: false, count: displayList().length };
  saveSettings({ displayId: display.id });
  placeWindow();
  updateTrayMenu();
  sendToRenderer('pet:display-changed', {
    id: display.id, index: display.index, label: display.label, count: displayList().length
  });
  return {
    ok: true,
    count: displayList().length,
    display: { id: display.id, index: display.index, label: display.label }
  };
}

// 다음 모니터로 한 번에 이동(모니터 순환). 모니터가 1개면 아무것도 하지 않는다.
function cycleDisplay() {
  const list = displayList();
  if (!win || list.length < 2) {
    return { ok: false, reason: 'single', count: list.length };
  }
  const cur = targetDisplay();
  const ci = cur ? list.findIndex((d) => String(d.id) === String(cur.id)) : 0;
  return moveToDisplay(list[(Math.max(0, ci) + 1) % list.length]);
}

function selectDisplay(id) {
  const d = findDisplay(id);
  if (!d) return { ok: false, reason: 'missing', count: displayList().length };
  return moveToDisplay(d);
}

function createWindow() {
  const start = targetDisplay();
  const wa = start ? start.workArea : screen.getPrimaryDisplay().workArea;
  // Windows 투명 오버레이: 사각 테두리·그림자·둥근 모서리가 잠깐이라도 그려지지 않도록
  // 프레임/DWM 장식과 배경을 전부 끈 상태로 만든 뒤, 첫 페인트가 준비되면 보여 준다.
  win = new BrowserWindow({
    width: Math.round(wa.width),
    height: WIN_H,
    x: Math.round(wa.x),
    y: Math.round(wa.y + wa.height - WIN_H),
    frame: false,
    transparent: true,
    hasShadow: false,
    thickFrame: false,          // Windows: 두꺼운 프레임(테두리·그림자) 제거
    roundedCorners: false,      // Windows 11: 둥근 모서리 클리핑 제거
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    show: false,
    title: '픽셀펫챗',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      // 첫 프레임이 준비되기 전에는 그리지 않아 흰/검 사각형이 번쩍이지 않게
      paintWhenInitiallyHidden: true
    }
  });
  win.setBackgroundColor('#00000000');
  if (typeof win.setMenuBarVisibility === 'function') win.setMenuBarVisibility(false);
  if (typeof win.setMenu === 'function') win.setMenu(null);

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
  // 다른 앱을 건드리면 입력 팝오버를 스스로 닫게 알린다.
  win.on('blur', () => sendToRenderer('pet:window-blur'));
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
  updateTrayMenu();
}

function monitorMenuItems() {
  const info = displayInfo();
  if (!info.canMove) {
    return [{ label: '🖥️ 모니터 1개 — 옮길 곳이 없어요', enabled: false }];
  }
  const items = [{ label: '다음 모니터로 옮기기 →', click: () => cycleDisplay() }];
  items.push({ type: 'separator' });
  info.displays.forEach((d) => {
    items.push({
      label: '모니터 ' + d.index + ' — ' + d.width + '×' + d.height + (d.primary ? ' (주)' : ''),
      type: 'radio',
      checked: !!info.current && String(info.current.id) === String(d.id),
      click: () => selectDisplay(d.id)
    });
  });
  return items;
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
    { label: '🖥️ 모니터 옮기기', submenu: monitorMenuItems() },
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

  // 모니터 구성이 바뀌면 저장된 모니터가 없을 수 있으니 다시 배치하고 트레이 메뉴를 갱신.
  const relayout = () => { placeWindow(); updateTrayMenu(); };
  screen.on('display-metrics-changed', relayout);
  screen.on('display-added', relayout);
  screen.on('display-removed', () => {
    relayout();
    sendToRenderer('pet:display-changed', displayInfo());
  });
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
  // 작업표시줄 아이콘이 없는(skipTaskbar) 투명 창이라 창/작업표시줄 깜빡임은 쓰지 않는다.
  // 새 메시지 알림은 렌더러의 말풍선 팝 + 캐릭터 잔동작이 담당한다.
});
ipcMain.handle('pet:get-displays', () => displayInfo());
ipcMain.handle('pet:cycle-display', () => cycleDisplay());
ipcMain.handle('pet:select-display', (_e, id) => selectDisplay(id));
ipcMain.on('pet:hide', () => { if (win) win.hide(); });
ipcMain.on('pet:quit', () => { quitting = true; app.quit(); });
// 입력 팝오버를 열 때는 키보드 입력을 받을 수 있도록 창을 앞으로 가져온다.
ipcMain.on('pet:focus-window', () => {
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) win.showInactive();
  win.focus();
});
// 팝오버를 닫으면 포커스를 놓아 업무 창으로 돌려준다.
ipcMain.on('pet:blur-window', () => {
  if (win && !win.isDestroyed() && win.isFocused()) win.blur();
});
ipcMain.on('pet:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url);
});
