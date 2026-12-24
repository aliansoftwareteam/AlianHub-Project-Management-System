const playbooks = require('./rolePlaybooks');

// What an agent can do, as the desktop app shows it: the name of its role and the skills switched on for it, named
// from the workspace's skill library.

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

module.exports = { roleNameOf, libraryOf, skillsOf };
