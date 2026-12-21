const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agents', {
  strings: () => ipcRenderer.invoke('agents:strings'),
  state: () => ipcRenderer.invoke('agents:state'),
  connect: (address) => ipcRenderer.invoke('agents:connect', String(address || '')),
  reopenSignIn: () => ipcRenderer.invoke('agents:reopen-sign-in'),
  cancelSignIn: () => ipcRenderer.invoke('agents:cancel-sign-in'),
  signOut: (deleteRecords) => ipcRenderer.invoke('agents:sign-out', deleteRecords === true),
  finishSetup: () => ipcRenderer.invoke('agents:finish-setup'),
  chooseFolder: () => ipcRenderer.invoke('agents:choose-folder'),
  refreshAgents: () => ipcRenderer.invoke('agents:agents-refresh'),
  switchAgent: (agentId, on) => ipcRenderer.invoke('agents:switch-agent', String(agentId || ''), on === true),
  choices: (agentId) => ipcRenderer.invoke('agents:choices', String(agentId || '')),
  saveChoices: (agentId, choices) => ipcRenderer.invoke('agents:save-choices', String(agentId || ''), { choices }),
  askAboutEverything: (agentId) => ipcRenderer.invoke('agents:save-choices', String(agentId || ''), { askAll: true }),
  pause: () => ipcRenderer.invoke('agents:pause'),
  carryOn: () => ipcRenderer.invoke('agents:carry-on'),
  stopJob: () => ipcRenderer.invoke('agents:stop-job'),
  forgetStop: () => ipcRenderer.invoke('agents:forget-stop'),
  copies: () => ipcRenderer.invoke('agents:copies'),
  restoreCopy: (id) => ipcRenderer.invoke('agents:restore-copy', String(id || '')),
  buildSupportFile: () => ipcRenderer.invoke('agents:support-build'),
  saveSupportFile: () => ipcRenderer.invoke('agents:support-save'),
  setStartWithWindows: (enabled) => ipcRenderer.invoke('agents:set-start-with-windows', enabled === true),
  claudeCheck: () => ipcRenderer.invoke('agents:claude-check'),
  claudeInstall: (agreed) => ipcRenderer.invoke('agents:claude-install', agreed === true),
  claudeSignIn: (way) => ipcRenderer.invoke('agents:claude-sign-in', String(way || 'claude')),
  renameComputer: (name) => ipcRenderer.invoke('agents:rename-computer', String(name || '')),
  refreshTeams: () => ipcRenderer.invoke('agents:teams-refresh'),
  draftTeam: (words) => ipcRenderer.invoke('agents:team-draft', String(words || '')),
  saveTeam: (team) => ipcRenderer.invoke('agents:team-save', team && typeof team === 'object' ? team : {}),
  giveTeamJob: (teamId, text) => ipcRenderer.invoke('agents:team-give-job', String(teamId || ''), String(text || '')),
  jobSteps: () => ipcRenderer.invoke('agents:job-steps'),
  forgetWake: () => ipcRenderer.invoke('agents:forget-wake'),
  forgetEnd: () => ipcRenderer.invoke('agents:forget-end'),
  checkNow: () => ipcRenderer.invoke('agents:check-now'),
  setHelpersAtOnce: (count) => ipcRenderer.invoke('agents:set-helpers-at-once', Number(count)),
  probeResult: (result) => ipcRenderer.invoke('agents:probe-result', result),
  onStep: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('agents:step', listener);
    return () => ipcRenderer.removeListener('agents:step', listener);
  },
  onProbe: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('agents:probe', listener);
    return () => ipcRenderer.removeListener('agents:probe', listener);
  },
  onState: (callback) => {
    const listener = (_event, next) => callback(next);
    ipcRenderer.on('agents:state', listener);
    return () => ipcRenderer.removeListener('agents:state', listener);
  },
});
