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
  listSkills: () => ipcRenderer.invoke('agents:skills'),
  createSkill: (skill) => ipcRenderer.invoke('agents:skill-create', skill && typeof skill === 'object' ? { name: String(skill.name || ''), description: String(skill.description || ''), instructions: String(skill.instructions || '') } : {}),
  updateSkill: (key, skill) => ipcRenderer.invoke('agents:skill-update', String(key || ''), skill && typeof skill === 'object' ? { name: String(skill.name || ''), description: String(skill.description || ''), instructions: String(skill.instructions || '') } : {}),
  retireSkill: (key) => ipcRenderer.invoke('agents:skill-retire', String(key || '')),
  claudeSkills: () => ipcRenderer.invoke('agents:claude-skills'),
  readClaudeSkill: (key) => ipcRenderer.invoke('agents:claude-skill-read', String(key || '')),
  pickClaudeSkill: () => ipcRenderer.invoke('agents:claude-skill-pick'),
  updateAgent: (agentId, body) => ipcRenderer.invoke('agents:update-agent', String(agentId || ''), body),
  updateTeam: (teamId, body) => ipcRenderer.invoke('agents:update-team', String(teamId || ''), body),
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
  claudeSignOut: () => ipcRenderer.invoke('agents:claude-sign-out'),
  claudeSignIn: (way) => ipcRenderer.invoke('agents:claude-sign-in', String(way || 'claude')),
  renameComputer: (name) => ipcRenderer.invoke('agents:rename-computer', String(name || '')),
  refreshTeams: () => ipcRenderer.invoke('agents:teams-refresh'),
  draftTeam: (words) => ipcRenderer.invoke('agents:team-draft', String(words || '')),
  readyMadeTeams: () => ipcRenderer.invoke('agents:ready-made-teams'),
  masterRules: () => ipcRenderer.invoke('agents:master-rules'),
  saveMasterRules: (rules) => ipcRenderer.invoke('agents:master-rules-save', rules && typeof rules === 'object' ? { words: String(rules.words || ''), limits: rules.limits && typeof rules.limits === 'object' ? { ...rules.limits } : {} } : {}),
  saveTeam: (team) => ipcRenderer.invoke('agents:team-save', team && typeof team === 'object' ? team : {}),
  giveTeamJob: (teamId, text) => ipcRenderer.invoke('agents:team-give-job', String(teamId || ''), String(text || '')),
  jobSteps: () => ipcRenderer.invoke('agents:job-steps'),
  forgetWake: () => ipcRenderer.invoke('agents:forget-wake'),
  forgetEnd: () => ipcRenderer.invoke('agents:forget-end'),
  checkNow: () => ipcRenderer.invoke('agents:check-now'),
  setHelpersAtOnce: (count) => ipcRenderer.invoke('agents:set-helpers-at-once', Number(count)),
  probeResult: (result) => ipcRenderer.invoke('agents:probe-result', result),
  talkState: (key) => ipcRenderer.invoke('agents:talk-state', typeof key === 'string' ? key : undefined),
  talk: (to, text, teamId, name) => ipcRenderer.invoke('agents:talk-send', { to: String(to || 'lead'), text: String(text || ''), teamId: teamId ? String(teamId) : null, name: String(name || '') }),
  talkQuick: (kind, to, teamId, name) => ipcRenderer.invoke('agents:talk-quick', String(kind || ''), { to: String(to || 'lead'), teamId: teamId ? String(teamId) : null, name: String(name || '') }),
  closeUp: (key) => ipcRenderer.invoke('agents:close-up', String(key || '')),
  stopAgent: (key) => ipcRenderer.invoke('agents:stop-agent', String(key || '')),
  refreshQuestions: () => ipcRenderer.invoke('agents:questions-refresh'),
  answerQuestion: (proposalId, yes) => ipcRenderer.invoke('agents:question-answer', String(proposalId || ''), yes === true),
  changeQuestion: (proposalId, words) => ipcRenderer.invoke('agents:question-change', String(proposalId || ''), String(words || '')),
  apps: () => ipcRenderer.invoke('agents:apps'),
  switchApp: (agentId, appKey, on, reads) => ipcRenderer.invoke('agents:app-switch', String(agentId || ''), String(appKey || ''), on === true, reads === true),
  result: (runId) => ipcRenderer.invoke('agents:result', String(runId || '')),
  recording: (runId) => ipcRenderer.invoke('agents:recording', String(runId || '')),
  recordings: () => ipcRenderer.invoke('agents:recordings'),
  days: () => ipcRenderer.invoke('agents:days'),
  openFile: (runId, file) => ipcRenderer.invoke('agents:open-file', String(runId || ''), String(file || '')),
  openFolder: (runId) => ipcRenderer.invoke('agents:open-folder', String(runId || '')),
  openTask: (runId) => ipcRenderer.invoke('agents:open-task', String(runId || '')),
  openLink: (url) => ipcRenderer.invoke('agents:open-link', String(url || '')),
  openInAlianHub: (place, id) => ipcRenderer.invoke('agents:open-in-alianhub', String(place || ''), id == null ? '' : String(id)),
  addLesson: (runId, text, forTeam) => ipcRenderer.invoke('agents:lesson-add', String(runId || ''), String(text || ''), forTeam === true),
  deleteLesson: (runId, lessonId) => ipcRenderer.invoke('agents:lesson-delete', String(runId || ''), String(lessonId || '')),
  setPrefs: (patch) => ipcRenderer.invoke('agents:set-prefs', patch && typeof patch === 'object' ? patch : {}),
  setShortcut: (keys) => ipcRenderer.invoke('agents:set-shortcut', keys && typeof keys === 'object' ? keys : {}),
  captureKeys: (on) => ipcRenderer.invoke('agents:capture-keys', on === true),
  setSetupStep: (step) => ipcRenderer.invoke('agents:setup-step', String(step || '')),
  useFolder: () => ipcRenderer.invoke('agents:use-folder'),
  tryOut: () => ipcRenderer.invoke('agents:try-out'),
  stopTryOut: () => ipcRenderer.invoke('agents:try-out-stop'),
  openTryOutFolder: () => ipcRenderer.invoke('agents:try-out-folder'),
  onGo: (callback) => {
    const listener = (_event, page) => callback(page);
    ipcRenderer.on('agents:go', listener);
    return () => ipcRenderer.removeListener('agents:go', listener);
  },
  onMasterRulesChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('agents:master-rules-changed', listener);
    return () => ipcRenderer.removeListener('agents:master-rules-changed', listener);
  },
  onSkillsChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('agents:skills-changed', listener);
    return () => ipcRenderer.removeListener('agents:skills-changed', listener);
  },
  onTryOut: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('agents:try-out', listener);
    return () => ipcRenderer.removeListener('agents:try-out', listener);
  },
  onTalk: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('agents:talk', listener);
    return () => ipcRenderer.removeListener('agents:talk', listener);
  },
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
