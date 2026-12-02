'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  isElectron: true,
  platform: process.platform,
  setInteractive: (value) => ipcRenderer.send('pet:interactive', !!value),
  getSettings: () => ipcRenderer.invoke('pet:get-settings'),
  saveSettings: (patch) => ipcRenderer.send('pet:save-settings', patch),
  incoming: () => ipcRenderer.send('pet:incoming'),
  focusDone: () => ipcRenderer.send('pet:focus-done'),
  hide: () => ipcRenderer.send('pet:hide'),
  quit: () => ipcRenderer.send('pet:quit'),
  focusWindow: () => ipcRenderer.send('pet:focus-window'),
  blurWindow: () => ipcRenderer.send('pet:blur-window'),
  openExternal: (url) => ipcRenderer.send('pet:open-external', url),
  onFocusInput: (cb) => ipcRenderer.on('pet:focus-input', () => cb()),
  onShowRoom: (cb) => ipcRenderer.on('pet:show-room', () => cb()),
  onShowPets: (cb) => ipcRenderer.on('pet:show-pets', () => cb()),
  onWindowBlur: (cb) => ipcRenderer.on('pet:window-blur', () => cb())
});
