const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (callback) => {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('small', {
  strings: () => ipcRenderer.invoke('small:strings'),
  state: () => ipcRenderer.invoke('small:state'),
  question: (proposalId) => ipcRenderer.invoke('small:question', String(proposalId || '')),
  ask: (text, teamId) => ipcRenderer.invoke('small:ask', String(text || ''), teamId ? String(teamId) : null),
  everyone: () => ipcRenderer.invoke('small:everyone'),
  pause: () => ipcRenderer.invoke('small:pause'),
  carryOn: () => ipcRenderer.invoke('small:carry-on'),
  answer: (proposalId, yes) => ipcRenderer.invoke('small:answer', String(proposalId || ''), yes === true),
  change: (proposalId, words) => ipcRenderer.invoke('small:change', String(proposalId || ''), String(words || '')),
  open: (page) => ipcRenderer.invoke('small:open', String(page || '')),
  hide: () => ipcRenderer.invoke('small:hide'),
  onState: listen('small:state'),
  onTalk: listen('small:talk'),
  onOpened: listen('small:opened'),
});
