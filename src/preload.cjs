const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("panes", {
  id: new URLSearchParams(location.search).get("id"),
  start: () => ipcRenderer.invoke("start"),
  act: (name, data) => ipcRenderer.invoke("act", name, data),
  on: (name, job) => {
    if (["state", "place", "wallpaper", "weather", "chime", "health", "news", "calendar", "part"].includes(name)) ipcRenderer.on(name, (_, data) => job(data));
  },
});
