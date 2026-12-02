'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  isElectron: true,
  platform: process.platform,
  setInteractive: (value) => ipcRenderer.send('pet:interactive', !!value),
  getSettings: () => ipcRenderer.invoke('pet:get-settings'),
  saveSettings: (patch) => ipcRenderer.send('pet:save-settings', patch),
  incoming: () => ipcRenderer.send('pet:incoming'),
  hide: () => ipcRenderer.send('pet:hide'),
  quit: () => ipcRenderer.send('pet:quit'),
  focusWindow: () => ipcRenderer.send('pet:focus-window'),
  blurWindow: () => ipcRenderer.send('pet:blur-window'),
  openExternal: (url) => ipcRenderer.send('pet:open-external', url),
  getDisplays: () => ipcRenderer.invoke('pet:get-displays'),
  cycleDisplay: () => ipcRenderer.invoke('pet:cycle-display'),
  selectDisplay: (id) => ipcRenderer.invoke('pet:select-display', id),
  onDisplayChanged: (cb) => ipcRenderer.on('pet:display-changed', (_e, d) => cb(d)),
  onFocusInput: (cb) => ipcRenderer.on('pet:focus-input', () => cb()),
  onShowRoom: (cb) => ipcRenderer.on('pet:show-room', () => cb()),
  onShowPets: (cb) => ipcRenderer.on('pet:show-pets', () => cb()),
  onWindowBlur: (cb) => ipcRenderer.on('pet:window-blur', () => cb())
});
