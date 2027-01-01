/* The finished job, the last 7 days and what wakes them up. Loaded by the window and by the tests. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Pages = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const COLOURS = ['researcher', 'planner', 'writer', 'checker'];
  const NOT_THERE = ['gone', 'refused'];
  const DAY_MS = 24 * 60 * 60 * 1000;

  const helperColour = (index) => COLOURS[((index % COLOURS.length) + COLOURS.length) % COLOURS.length];

  const countOf = (day) => (Number(day.done) || 0) + (Number(day.failed) || 0) + (Number(day.stopped) || 0);

  /* The last 7 days as data: the server's counts as they are, with each bar's height against the busiest day. */
  const todayModel = (data) => {
    const agents = (data && Array.isArray(data.agents)) ? data.agents : [];
    const to = data && data.to;
    const max = Math.max(1, ...agents.flatMap((agent) => (agent.days || []).map(countOf)));
    const rows = agents.map((agent, index) => ({
      agentId: String(agent.agentId || ''),
      name: agent.name || '',
      deleted: agent.deleted === true,
      colour: index === 0 ? 'lead' : helperColour(index - 1),
      days: (agent.days || []).map((day) => ({
        date: day.date, done: Number(day.done) || 0, failed: Number(day.failed) || 0, stopped: Number(day.stopped) || 0, total: countOf(day), share: countOf(day) / max,
      })),
      total: { done: Number((agent.total || {}).done) || 0, failed: Number((agent.total || {}).failed) || 0, stopped: Number((agent.total || {}).stopped) || 0 },
    }));
    const dates = rows.length ? rows[0].days.map((day) => day.date) : [];
    const doneToday = rows.reduce((sum, row) => sum + ((row.days.find((day) => day.date === to) || {}).done || 0), 0);
    let title = { key: 'today.titleMany', params: { count: doneToday } };
    if (doneToday === 0) title = { key: 'today.titleNone', params: {} };
    if (doneToday === 1) title = { key: 'today.titleOne', params: {} };
    return { title, rows, dates, to, max, timeZone: data && data.timeZone };
  };

  /* AlianHub counts its days in the person's own time zone there, which may not be this computer's. Swedish writes a date as 2026-12-21. */
  const dateKey = (ms, timeZone) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date(ms));

  /* Jobs recorded on this computer for one agent and day: a lead's name is on the recording. */
  const localJobsOn = (local, name, date, timeZone) => (local || []).filter((job) => job.agentName === name && dateKey(job.endedAt, timeZone) === date);

  /* The finished job as data, from the run detail's `job`, or from this computer's recording when AlianHub gives none. */
  const resultModel = ({ job = null, local = null, outcome = '' } = {}) => {
    const state = (job && job.status) || (local && local.state) || 'done';
    const roster = (local && local.team && Array.isArray(local.team.roster)) ? local.team.roster : [];
    const fromServer = Boolean(job && Array.isArray(job.agents) && job.agents.length);
    let helperIndex = 0;
    const agents = (fromServer ? job.agents : roster.map((m) => ({ name: m.name, role: m.key === 'lead' ? 'lead' : 'helper', actions: [] }))).map((agent) => {
      const lead = agent.role === 'lead';
      const colour = lead ? 'lead' : helperColour(helperIndex++);
      const actions = Array.isArray(agent.actions) ? agent.actions : [];
      const applied = actions.filter((a) => a.state === 'applied').length;
      const pending = actions.filter((a) => a.state === 'pending').length;
      const failed = actions.filter((a) => a.state === 'failed').length;
      let line = { key: 'result.worked', params: {} };
      if (applied === 1) line = { key: 'result.changesOne', params: {} };
      if (applied > 1) line = { key: 'result.changesMany', params: { count: applied } };
      const notes = [];
      if (pending) notes.push({ key: pending === 1 ? 'result.waitingOne' : 'result.waitingMany', params: { count: pending } });
      if (failed) notes.push({ key: failed === 1 ? 'result.failedOne' : 'result.failedMany', params: { count: failed } });
      return {
        name: agent.name || '', lead, colour, line, notes,
        things: actions.map((a) => ({ name: a.entityName || '', state: a.state === 'applied' || a.state === 'failed' || a.state === 'pending' ? a.state : 'applied' })),
      };
    });
    const leadName = (agents.find((a) => a.lead) || agents[0] || {}).name || (local && local.agentName) || '';
    const titleKey = { stopped: 'result.titleStopped', failed: 'result.titleFailed' }[state] || 'result.titleDone';
    const gone = !job && NOT_THERE.includes(outcome);
    let sub = { key: agents.length === 1 ? 'result.subOne' : 'result.subMany', params: { count: agents.length } };
    if (!job) sub = { key: gone ? 'result.subGone' : 'result.subLocal', params: {} };
    let answer = null;
    if (job && job.result) {
      if (job.comment && job.task) answer = { key: 'result.answerOnTask', params: { name: job.task.name || job.task.key || '' }, text: job.result };
      else if (job.task) answer = { key: 'result.answerHeld', params: {}, text: job.result };
      else answer = { key: 'result.answerNoTask', params: {}, text: job.result };
    }
    const files = [
      ...((local && local.made) || []).map((file) => ({ file, kind: 'made' })),
      ...((local && local.changed) || []).map((file) => ({ file, kind: 'changed' })),
    ];
    return {
      state, agents, files, answer, sub,
      title: leadName && !(gone && state === 'done') ? { key: titleKey, params: { name: leadName } } : { key: 'result.titleNoName', params: {} },
      task: job && job.task ? { name: job.task.name || job.task.key || '' } : null,
      projectId: (job && job.projectId) || null,
      team: job && job.team ? { name: job.team.name || '' } : null,
      canReplay: Boolean(local && local.stepCount),
    };
  };

  const minutesOf = (time) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  };

  /* A point on the 24-hour clock: midnight at the top, 06:00 on the right. */
  const clockPoint = (cx, cy, r, minutes) => {
    const angle = (minutes / 1440) * 2 * Math.PI - Math.PI / 2;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const quietArc = (quiet, { cx = 150, cy = 150, r = 120 } = {}) => {
    if (!quiet || !quiet.on) return null;
    const from = minutesOf(quiet.from);
    const to = minutesOf(quiet.to);
    if (from === to) return null;
    const span = (to - from + 1440) % 1440;
    const a = clockPoint(cx, cy, r, from);
    const b = clockPoint(cx, cy, r, to);
    const round = (n) => Math.round(n * 100) / 100;
    return `M ${round(a.x)} ${round(a.y)} A ${r} ${r} 0 ${span > 720 ? 1 : 0} 1 ${round(b.x)} ${round(b.y)}`;
  };

  const WAKE_UPS = [
    { key: 'task', on: true, icon: 'list-check' }, { key: 'mention', on: true, icon: 'at' }, { key: 'message', on: true, icon: 'message' },
    { key: 'email', on: false, icon: 'mail' }, { key: 'time', on: false, icon: 'clock' }, { key: 'meeting', on: false, icon: 'calendar-event' },
  ];

  /* The window's part: `ctx` brings the window's helpers, so these screens share its words and look. */
  const create = (ctx) => {
    const { t, el, byId, avatarNode, go } = ctx;
    const agents = () => window.agents;
    let result = null;
    const lessonDrafts = new Map();
    let today = null;
    let dayPick = null;

    const say = (node, key, params) => {
      node.textContent = key ? t(key, params) : '';
      node.hidden = !key;
    };

    const whenWords = (ms) => new Date(ms).toLocaleString([], { weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    const clockOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

    const dayWords = (date, to) => {
      if (date === to) return t('today.todayWord');
      const [y, m, d] = String(date).split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric' });
    };

    const stateWords = (state) => t({ stopped: 'today.stateStopped', failed: 'today.stateFailed' }[state] || 'today.stateDone');

    const renderLessons = () => {
      const list = byId('lessons-list');
      const lessons = (result && result.lessons) || [];
      if (!lessons.length) {
        list.replaceChildren(el('li', { className: 'lessons__none', text: t('result.lessonsNone') }));
        return;
      }
      list.replaceChildren(...lessons.map((lesson) => {
        const children = [el('span', { className: 'lessons__text', text: lesson.text || '' })];
        if (lesson.canDelete) {
          const forget = el('button', { className: 'btn btn--ghost btn--small', type: 'button', 'aria-label': t('result.forgetLabel', { text: lesson.text || '' }), text: t('result.forget') });
          forget.addEventListener('click', async () => {
            const { runId } = result;
            forget.disabled = true;
            const res = await agents().deleteLesson(runId, String(lesson._id));
            if (result.runId !== runId) return;
            const outcome = res && res.outcome;
            if (outcome === 'ok' || outcome === 'gone') {
              result.lessons = result.lessons.filter((l) => l._id !== lesson._id);
              renderLessons();
              say(byId('teach-message'), 'result.forgotten');
              byId('teach-text').focus();
              return;
            }
            forget.disabled = false;
            say(byId('teach-message'), outcome === 'refused' ? 'result.errors.forgetRefused' : 'result.errors.failed');
          });
          children.push(forget);
        }
        return el('li', { className: 'lessons__item' }, children);
      }));
    };

    const gotRow = (title, sub, action) => el('li', { className: 'got__row' }, [
      el('div', { className: 'got__text' }, [el('span', { className: 'got__title', text: title }), sub ? el('span', { className: 'got__sub', text: sub }) : null]),
      action,
    ]);

    const linkButton = (text, label, onClick) => {
      const button = el('button', { className: 'link', type: 'button', 'aria-label': label || null, text });
      button.addEventListener('click', onClick);
      return button;
    };

    const openThing = async (call, failed) => {
      const { runId } = result;
      const res = await call(runId);
      if (result.runId === runId) say(byId('result-message'), res && res.ok ? null : failed);
    };

    const renderResult = () => {
      if (!result) return;
      const loading = result.phase === 'loading';
      const failed = result.phase === 'failed';
      const gone = result.phase === 'gone';
      byId('result-retry').hidden = !failed;
      if (loading || failed || gone) {
        byId('result-title').textContent = t('result.titleNoName');
        byId('result-sub').textContent = t({ loading: 'result.loading', failed: 'result.failed', gone: 'result.gone' }[result.phase]);
        byId('result-again').hidden = true;
        byId('result-agents').replaceChildren();
        byId('result-got').replaceChildren();
        byId('teach-form').hidden = true;
        byId('lessons-title').hidden = true;
        byId('lessons-list').replaceChildren();
        byId('teach-body').textContent = '';
        return;
      }
      const model = result.model;
      byId('result-title').textContent = t(model.title.key, model.title.params);
      byId('result-sub').textContent = t(model.sub.key, model.sub.params);
      byId('result-again').hidden = !model.canReplay;
      byId('result-agents').replaceChildren(...model.agents.map((agent) => {
        const details = agent.things.length ? el('details', { className: 'result__did' }, [
          el('summary', { text: t('result.detailsLabel', { name: agent.name }) }),
          el('ul', {}, agent.things.map((thing) => el('li', { text: thing.name ? t('result.thing', { name: thing.name, state: t(`result.state${thing.state[0].toUpperCase()}${thing.state.slice(1)}`) }) : t('result.thingNoName', { state: t(`result.state${thing.state[0].toUpperCase()}${thing.state.slice(1)}`) }) }))),
        ]) : null;
        return el('li', { className: 'result__agent' }, [
          avatarNode(agent.name, { lead: agent.lead }),
          el('div', { className: 'result__who' }, [
            el('p', { className: 'result__name', text: agent.name }),
            el('p', { className: 'result__line', text: [t(agent.line.key, agent.line.params), ...agent.notes.map((n) => t(n.key, n.params))].join('. ') }),
            details,
          ]),
        ]);
      }));
      const rows = [];
      if (model.answer) {
        rows.push(el('li', { className: 'got__row got__row--answer' }, [
          el('div', { className: 'got__text' }, [
            el('span', { className: 'got__title', text: t('result.answer') }),
            el('span', { className: 'got__sub', text: t(model.answer.key, model.answer.params) }),
            el('p', { className: 'got__answer', tabindex: '0', text: model.answer.text }),
          ]),
        ]));
      }
      if (model.task) rows.push(gotRow(model.task.name, t('result.task'), linkButton(t('result.openTask'), t('result.openTaskLabel', { name: model.task.name }), () => openThing((runId) => agents().openTask(runId), 'needs.openFailed'))));
      model.files.forEach(({ file, kind }) => {
        rows.push(gotRow(file, t(kind === 'made' ? 'result.fileMade' : 'result.fileChanged'), linkButton(t('result.openFile'), t('result.openFileLabel', { file }), () => openThing((runId) => agents().openFile(runId, file), 'result.fileGone'))));
      });
      if (model.files.length) rows.push(gotRow(t('result.openFolder'), result.local && result.local.folderShort ? t('result.fileIn', { folder: result.local.folderShort }) : '', linkButton(t('result.openFolder'), null, () => openThing((runId) => agents().openFolder(runId), 'result.folderGone'))));
      if (!model.files.length) rows.push(el('li', { className: 'got__row' }, [el('span', { className: 'got__sub', text: t('result.noFiles') })]));
      byId('result-got').replaceChildren(...rows);
      const canTeach = Boolean(model.projectId);
      byId('teach-form').hidden = !canTeach;
      byId('lessons-title').hidden = !canTeach;
      byId('teach-body').textContent = t(canTeach ? 'result.teachBody' : 'result.noProject');
      byId('teach-team-row').hidden = !model.team;
      if (model.team) byId('teach-team-label').textContent = t('result.teachTeam', { team: model.team.name });
      if (canTeach) renderLessons();
      else byId('lessons-list').replaceChildren();
    };

    const loadResult = async () => {
      const { runId } = result;
      const answer = await agents().result(runId);
      if (!result || result.runId !== runId) return;
      if (!answer || (!answer.job && !answer.local)) {
        result = { runId, phase: answer && NOT_THERE.includes(answer.outcome) ? 'gone' : 'failed' };
      } else {
        result = {
          runId, phase: 'ok', local: answer.local, model: resultModel(answer),
          lessons: (answer.lessons && Array.isArray(answer.lessons.list)) ? answer.lessons.list : [],
        };
      }
      renderResult();
    };

    const openResult = (runId) => {
      const field = byId('teach-text');
      if (result) lessonDrafts.set(result.runId, field.value);
      result = { runId: String(runId), phase: 'loading' };
      field.value = lessonDrafts.get(result.runId) || '';
      say(byId('teach-message'), null);
      say(byId('result-message'), null);
      go('result');
      renderResult();
      return loadResult();
    };

    const teach = async () => {
      if (!result || result.phase !== 'ok') return;
      const field = byId('teach-text');
      const typed = field.value;
      const text = typed.replace(/\s+/g, ' ').trim();
      if (!text || text.length > 500) {
        say(byId('teach-message'), 'result.errors.text');
        field.focus();
        return;
      }
      const { runId } = result;
      byId('teach-save').disabled = true;
      const res = await agents().addLesson(runId, text, byId('teach-team').checked);
      byId('teach-save').disabled = false;
      const saved = Boolean(res && res.outcome === 'ok' && res.lesson);
      if (result.runId !== runId) {
        if (saved && lessonDrafts.get(runId) === typed) lessonDrafts.delete(runId);
        return;
      }
      if (saved) {
        result.lessons = [...result.lessons, res.lesson];
        if (field.value === typed) field.value = '';
        renderLessons();
        say(byId('teach-message'), 'result.saved');
        return;
      }
      const code = res && res.code;
      const known = ['text', 'instruction', 'exists', 'agent', 'team', 'scope', 'project'];
      let key = 'result.errors.failed';
      if (known.includes(code)) key = `result.errors.${code}`;
      else if (res && res.outcome === 'refused') key = 'result.errors.refused';
      else if (res && res.outcome === 'gone') key = 'result.errors.gone';
      say(byId('teach-message'), key);
      field.focus();
    };

    const seeAgain = async () => {
      const journal = await agents().recording(result.runId);
      if (!journal || !journal.team || !Array.isArray(journal.steps) || !journal.steps.length) {
        say(byId('result-message'), 'result.seeAgainNone');
        return;
      }
      ctx.replay(journal);
    };

    const renderDay = () => {
      const card = byId('today-day');
      const row = today && today.model && today.model.rows.find((r) => r.agentId === (dayPick && dayPick.agentId));
      const day = row && row.days.find((d) => d.date === dayPick.date);
      card.hidden = !day;
      if (!day) return;
      byId('today-day-face').replaceChildren(avatarNode(row.name, { size: 'lg' }));
      byId('today-day-title').textContent = t('today.dayTitle', { name: row.name, day: dayWords(day.date, today.model.to) });
      const jobs = localJobsOn(today.local, row.name, day.date, today.model.timeZone);
      const body = byId('today-day-body');
      body.textContent = day.total ? t('today.dayBody', day) : t('today.dayNone');
      const opens = jobs.map((job) => {
        const open = el('button', { className: 'btn btn--small', type: 'button', text: t('today.openJobAt', { time: clockOf(job.endedAt) }) });
        open.addEventListener('click', () => openResult(job.runId));
        return open;
      });
      const old = card.querySelector('.day-card__opens');
      if (old) old.remove();
      if (opens.length) card.appendChild(el('div', { className: 'day-card__opens' }, opens));
    };

    /* Sizes go through the style object: the window's rules refuse style written into the page. */
    const part = (kind, count) => {
      if (!count) return null;
      const node = el('span', { className: `chart__part chart__part--${kind}` });
      node.style.flexGrow = String(count);
      return node;
    };

    const renderToday = () => {
      if (!today) return;
      const status = byId('today-status');
      byId('today-retry').hidden = today.phase !== 'failed';
      if (today.phase === 'loading') status.textContent = t('today.loading');
      else if (today.phase === 'failed') status.textContent = t('today.failed');
      else status.textContent = today.model.rows.length ? '' : t('today.noAgents');
      const model = today.model;
      byId('today-title').textContent = model ? t(model.title.key, model.title.params) : t('nav.today');
      const chart = byId('today-chart');
      if (model && model.rows.length) {
        const head = el('div', { className: 'chart__row chart__row--head', 'aria-hidden': 'true' }, [
          el('span', { className: 'chart__who' }),
          ...model.dates.map((date) => el('span', { className: 'chart__day', text: dayWords(date, model.to) })),
        ]);
        const rows = model.rows.map((row) => el('div', { className: 'chart__row' }, [
          el('div', { className: 'chart__who' }, [avatarNode(row.name, { tone: row.days.some((d) => d.total) ? '' : 'off' }), el('span', { className: 'chart__name', text: row.deleted ? t('today.deleted', { name: row.name }) : row.name })]),
          ...row.days.map((day) => {
            const picked = dayPick && dayPick.agentId === row.agentId && dayPick.date === day.date;
            const bar = el('button', {
              className: `chart__bar${picked ? ' chart__bar--on' : ''}`, type: 'button', 'aria-pressed': String(Boolean(picked)),
              'aria-label': t('today.bar', { name: row.name, day: dayWords(day.date, model.to), done: day.done, failed: day.failed, stopped: day.stopped }),
            }, [el('span', { className: 'chart__stack' }, [
              part('stopped', day.stopped), part('failed', day.failed), part('done', day.done),
            ])]);
            bar.firstChild.style.height = `${Math.round(day.share * 100)}%`;
            bar.addEventListener('click', () => {
              dayPick = { agentId: row.agentId, date: day.date };
              renderToday();
              const again = byId('today-chart').querySelector('.chart__bar--on');
              if (again) again.focus();
            });
            return bar;
          }),
        ]));
        chart.replaceChildren(head, ...rows);
      } else {
        chart.replaceChildren();
      }
      renderDay();
      const here = byId('today-here');
      const { local } = today;
      if (!local) here.replaceChildren();
      else if (!local.length) here.replaceChildren(el('li', { className: 'here__none', text: t('today.hereNone') }));
      else {
        here.replaceChildren(...local.slice(0, 20).map((job) => {
          const when = whenWords(job.endedAt);
          const words = job.agentName ? t('today.hereLine', { name: job.agentName, when }) : t('today.hereNoName', { when });
          const open = el('button', { className: 'btn btn--small', type: 'button', 'aria-label': t('today.openJobLabel', { line: words }), text: t('today.openJob') });
          open.addEventListener('click', () => openResult(job.runId));
          return el('li', { className: 'here__item' }, [el('span', { className: 'here__text' }, [el('span', { className: 'here__title', text: words }), el('span', { className: 'here__state', text: stateWords(job.state) })]), open]);
        }));
      }
    };

    const loadToday = async () => {
      today = { phase: 'loading', model: today && today.model, local: today && today.local };
      renderToday();
      const [days, local] = await Promise.all([agents().days(), agents().recordings()]);
      const ok = days && days.outcome === 'ok' && days.days;
      today = { phase: ok ? 'ok' : 'failed', model: ok ? todayModel(days.days) : null, local: Array.isArray(local) ? local : [] };
      renderToday();
    };

    const renderWakeUps = (state) => {
      const quiet = (state && state.prefs && state.prefs.quiet) || null;
      byId('wake-quiet').textContent = quiet && quiet.on ? t('wakeUps.quietOn', { from: quiet.from, to: quiet.to }) : t('wakeUps.quietOff');
      const svg = byId('wake-clock');
      const key = JSON.stringify(quiet);
      if (svg.dataset.key !== key) {
        svg.dataset.key = key;
        const NS = 'http://www.w3.org/2000/svg';
        const node = (tag, attrs) => {
          const made = document.createElementNS(NS, tag);
          Object.entries(attrs).forEach(([name, value]) => made.setAttribute(name, String(value)));
          return made;
        };
        const parts = [node('circle', { class: 'clock__face', cx: 150, cy: 150, r: 140 }), node('circle', { class: 'clock__ring', cx: 150, cy: 150, r: 120 })];
        for (let hour = 0; hour < 24; hour += 1) {
          const a = clockPoint(150, 150, 104, hour * 60);
          const b = clockPoint(150, 150, hour % 6 ? 110 : 96, hour * 60);
          parts.push(node('line', { class: 'clock__tick', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
          if (!(hour % 6)) {
            const p = clockPoint(150, 150, 78, hour * 60);
            const label = node('text', { class: 'clock__label', x: p.x, y: p.y + 6, 'text-anchor': 'middle' });
            label.textContent = String(hour);
            parts.push(label);
          }
        }
        const arc = quietArc(quiet);
        if (arc) parts.push(node('path', { class: 'clock__quiet', d: arc }));
        svg.replaceChildren(...parts);
      }
      const list = byId('wake-list');
      if (!list.childElementCount) {
        list.replaceChildren(...WAKE_UPS.map((row) => {
          const title = t(`wakeUps.rows.${row.key}.title`);
          const id = `wake-${row.key}`;
          const status = row.on
            ? el('span', { className: 'pill pill--work', id: `${id}-state`, text: t('wakeUps.on') })
            : el('button', {
              className: 'switch', type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-disabled': 'true',
              'aria-label': t('wakeUps.laterLabel', { name: title }), id: `${id}-state`,
            }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
          return el('li', { className: `row wake${row.on ? '' : ' wake--later'}` }, [
            avatarNode('', { icon: row.icon, tone: row.on ? '' : 'off' }),
            el('div', { className: 'row__text' }, [
              el('span', { className: 'row__title', id: `${id}-title`, text: title }),
              el('span', { className: 'row__body', text: t(`wakeUps.rows.${row.key}.body`) }),
            ]),
            row.on ? null : el('span', { className: 'later', 'aria-hidden': 'true', text: t('wakeUps.later') }),
            status,
          ]);
        }));
      }
    };

    const wire = () => {
      byId('teach-form').addEventListener('submit', (event) => {
        event.preventDefault();
        teach();
      });
      byId('result-again').addEventListener('click', () => seeAgain());
      byId('result-retry').addEventListener('click', () => result && openResult(result.runId));
      byId('result-back').addEventListener('click', () => go('today'));
      byId('today-retry').addEventListener('click', () => loadToday());
      byId('wake-change').addEventListener('click', () => {
        go('settings');
        byId('pref-quiet').focus();
      });
    };

    const forgetDrafts = () => {
      lessonDrafts.clear();
      byId('teach-text').value = '';
    };

    return { openResult, renderResult, loadToday, renderToday, renderWakeUps, wire, forgetDrafts, resultRunId: () => (result ? result.runId : null) };
  };

  return { todayModel, resultModel, localJobsOn, quietArc, clockPoint, dateKey, WAKE_UPS, create, DAY_MS };
});
