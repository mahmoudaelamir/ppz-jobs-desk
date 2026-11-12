const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desk", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (s) => ipcRenderer.invoke("settings:save", s),
  api: (method, path, body) => ipcRenderer.invoke("api", method, path, body),
  open: (url) => ipcRenderer.invoke("open", url),
  version: () => ipcRenderer.invoke("version"),
});
