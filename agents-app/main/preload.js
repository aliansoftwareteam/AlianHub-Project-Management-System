const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agents', {
  strings: () => ipcRenderer.invoke('agents:strings'),
  state: () => ipcRenderer.invoke('agents:state'),
  connect: (address) => ipcRenderer.invoke('agents:connect', String(address || '')),
  reopenSignIn: () => ipcRenderer.invoke('agents:reopen-sign-in'),
  cancelSignIn: () => ipcRenderer.invoke('agents:cancel-sign-in'),
  signOut: () => ipcRenderer.invoke('agents:sign-out'),
  setStartWithWindows: (enabled) => ipcRenderer.invoke('agents:set-start-with-windows', enabled === true),
  claudeCheck: () => ipcRenderer.invoke('agents:claude-check'),
  claudeInstall: (agreed) => ipcRenderer.invoke('agents:claude-install', agreed === true),
  claudeSignIn: (way) => ipcRenderer.invoke('agents:claude-sign-in', String(way || 'claude')),
  renameComputer: (name) => ipcRenderer.invoke('agents:rename-computer', String(name || '')),
  onState: (callback) => {
    const listener = (_event, next) => callback(next);
    ipcRenderer.on('agents:state', listener);
    return () => ipcRenderer.removeListener('agents:state', listener);
  },
});
