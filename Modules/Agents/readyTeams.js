const { roleKey } = require('../AssignmentRules/dispatcher/settings');
const playbooks = require('./rolePlaybooks');

const SUMMARY_MAX = 280;
const DESCRIPTION_MAX = 1000;
const LEAD_NAMES = Object.freeze([/\bLead$/, /\b(Manager|Planner)$/]);

const kindOrder = () => require('./companyBlueprints.json').industries.map((industry) => industry.id);

/*
 * A playbook names no lead, so a team's lead is the role whose name says it leads, then one that manages or plans,
 * then the one that hands the most work to the rest of the team. The others follow by the same measure.
 */
const ranked = (roles) => {
    const slugs = new Set(roles.map((role) => role.slug));
    const handsTo = (role) => role.handsTo.filter((slug) => slugs.has(slug) && slug !== role.slug).length;
    const handedBy = (role) => roles.filter((other) => other !== role && other.handsTo.includes(role.slug)).length;
    const named = (role) => {
        const at = LEAD_NAMES.findIndex((words) => words.test(role.name));
        return at < 0 ? LEAD_NAMES.length : at;
    };
    return roles.map((role, order) => ({ role, order }))
        .sort((a, b) => named(a.role) - named(b.role) || handsTo(b.role) - handsTo(a.role) || handedBy(b.role) - handedBy(a.role) || a.order - b.order)
        .map(({ role }) => role);
};

/*
 * AlianHub's roles by kind of company and team, each team's lead first, summed up in the company's own playbook words.
 * `edited` maps a role's key to the company's text for it; `agents` are the person's own, so a role one of them already
 * plays is offered as that agent.
 */
const catalogue = ({ edited = new Map(), agents = [] } = {}) => {
    const playing = new Map();
    agents.filter((agent) => agent && agent.role).forEach((agent) => {
        if (!playing.has(agent.role)) playing.set(agent.role, { _id: String(agent._id), name: agent.name || '' });
    });
    const kinds = new Map();
    playbooks.all().forEach((role) => {
        if (!kinds.has(role.blueprint)) kinds.set(role.blueprint, new Map());
        const teams = kinds.get(role.blueprint);
        if (!teams.has(role.team)) teams.set(role.team, []);
        teams.get(role.team).push(role);
    });
    const order = kindOrder();
    const place = (kind) => (order.includes(kind) ? order.indexOf(kind) : order.length);
    return {
        kinds: [...kinds].sort(([a], [b]) => place(a) - place(b) || a.localeCompare(b)).map(([kind, teams]) => ({
            key: kind,
            teams: [...teams].map(([team, roles]) => ({
                key: team,
                roles: ranked(roles).map((role) => {
                    const key = roleKey(role);
                    const body = edited.get(key);
                    return { key, name: role.name, summary: playbooks.summary(body ? { ...role, body } : role, SUMMARY_MAX), agent: playing.get(key) || null };
                }),
            })),
        })),
    };
};

/* What an agent made for a role says it does: the start of its playbook's "Who it is", in the company's own words. */
const descriptionOf = (role) => playbooks.summary(role, DESCRIPTION_MAX);

module.exports = { SUMMARY_MAX, DESCRIPTION_MAX, ranked, catalogue, descriptionOf };
