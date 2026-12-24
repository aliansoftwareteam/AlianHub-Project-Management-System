const playbooks = require('./rolePlaybooks');

// What an agent can do, as the desktop app shows it and as each job on the PC carries it: its role and the skills
// switched on for it, named from the workspace's skill library.

const SHARE_MAX = 12000;
const ANSWER_SHAPE = /\n\s*Return ONLY JSON[\s\S]*$/i;

const roleNameOf = (role) => {
    const [blueprint, slug, rest] = String(role || '').split('/');
    const found = rest === undefined && blueprint && slug ? playbooks.find(blueprint, slug) : null;
    return found ? found.name : '';
};

const libraryOf = async (companyId) => new Map((await require('./skillRecord').listSkills(companyId)).map((skill) => [String(skill.key), skill]));

const keyOf = (skill) => String((typeof skill === 'string' ? skill : skill && skill.key) || '');

/* withOff keeps the skills an agent names but has switched off, so an edit can send them back as AlianHub's own editor does. */
const skillsOf = (agent, library = new Map(), { described = false, withOff = false } = {}) => (Array.isArray(agent && agent.skills) ? agent.skills : [])
    .filter((skill) => skill && keyOf(skill) && (withOff || skill.enabled !== false))
    .map((skill) => {
        const key = keyOf(skill);
        const known = library.get(key);
        const name = (known && known.name) || (typeof skill === 'object' && skill.name) || key;
        const on = withOff ? { enabled: skill.enabled !== false } : {};
        if (!described) return { key, name, ...on };
        return { key, name, description: (known && known.description) || '', ...on, ...(Array.isArray(skill.actions) ? { actions: skill.actions.map(String) } : {}) };
    });

/* A skill's own working words, without the answer shape AlianHub's server runs ask of it; null for one that cannot work. */
const instructionsOf = async (companyId, key) => {
    const record = require('./skillRecord');
    const skill = await record.getSkill(companyId, key).catch(() => null);
    if (!skill) return null;
    if (skill.source === record.SOURCE.DATA) {
        const doc = await record.findData(companyId, key).catch(() => null);
        return String((doc && doc.prompt && doc.prompt.instructions) || '').trim();
    }
    return String(skill.systemPrompt || '').replace(ANSWER_SHAPE, '').trim();
};

/* The texts cut to one length, the longest that lets all of them fit in max, so only the longest lose their ends. */
const fitTo = (texts, max) => {
    const total = (level) => texts.reduce((sum, text) => sum + Math.min(text.length, level), 0);
    if (total(Infinity) <= max) return { texts, cut: false };
    let low = 0;
    let high = Math.max(...texts.map((text) => text.length));
    while (low < high) {
        const level = Math.ceil((low + high) / 2);
        if (total(level) <= max) low = level;
        else high = level - 1;
    }
    return { texts: texts.map((text) => text.slice(0, low)), cut: true };
};

/* What the agent brings to a job on a person's PC: its description, its role's playbook as the company keeps it, and each skill that is on and can work. */
const aboutOf = async (companyId, agent, library = new Map()) => {
    const [blueprint, slug, rest] = String((agent && agent.role) || '').split('/');
    const role = rest === undefined && blueprint && slug ? await require('./rolePlaybookOverrides').findFor(companyId, blueprint, slug).catch(() => null) : null;
    const roleText = role ? String(role.body || '').trim() : '';
    // A role's own skill is made from its playbook, which the agent reads already; sending it twice would halve the share.
    const skills = (await Promise.all(skillsOf(agent, library, { described: true }).map(async (skill) => {
        const instructions = await instructionsOf(companyId, skill.key);
        if (instructions === null) return null;
        return { name: skill.name, description: skill.description, instructions: roleText && instructions && roleText.startsWith(instructions) ? '' : instructions };
    }))).filter(Boolean);
    const { texts, cut } = fitTo([
        String((agent && agent.description) || ''), roleText, ...skills.flatMap((skill) => [skill.name, skill.description, skill.instructions]),
    ], SHARE_MAX);
    const [description, playbook, ...skillTexts] = texts;
    return {
        description,
        role: role ? { name: role.name, playbook } : null,
        skills: skills.map((skill, i) => ({ name: skillTexts[i * 3], description: skillTexts[i * 3 + 1], instructions: skillTexts[i * 3 + 2] })),
        cut,
    };
};

module.exports = { SHARE_MAX, roleNameOf, libraryOf, skillsOf, instructionsOf, fitTo, aboutOf };
