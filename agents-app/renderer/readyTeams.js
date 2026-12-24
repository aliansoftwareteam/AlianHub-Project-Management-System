/* New team's ready-made teams as data: AlianHub's roles by kind of company and team, turned into a lead and helpers. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReadyTeams = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const HELPERS_MAX = 5;
  const CARD_ROLES_MIN = 2;

  const slugOf = (roleKey) => String(roleKey).split('/')[1] || '';

  /* A key AlianHub sent that the words don't name yet, shown as words: "sales-orders" reads "Sales orders". */
  const labelOf = (key) => {
    const words = String(key || '').replace(/-/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  const listOf = (names) => new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(names);

  const cardsOf = (kind) => (kind ? kind.teams.filter((team) => team.roles.length >= CARD_ROLES_MIN) : []);

  const memberOf = (role, ownLine) => (role.agent
    ? { ref: role.agent._id, agentId: role.agent._id, newKey: null, name: role.agent.name, description: ownLine(role), existing: true, role: role.key, roleName: role.name, renaming: false }
    : { ref: `new:${slugOf(role.key)}`, agentId: null, newKey: slugOf(role.key), name: role.name, description: role.summary, existing: false, role: role.key, roleName: role.name, renaming: false });

  const draftOf = (kind, team, { ownLine = () => '' } = {}) => {
    const [lead, ...helpers] = team.roles.map((role) => memberOf(role, ownLine));
    return { lead, helpers: helpers.slice(0, HELPERS_MAX), ready: { kind: kind.key, team: team.key } };
  };

  const rolesIn = (draft) => new Set([draft.lead, ...draft.helpers].map((member) => member.role).filter(Boolean));

  const teamOf = (catalogue, kindKey, teamKey) => {
    const kind = catalogue.kinds.find((one) => one.key === kindKey);
    return kind ? kind.teams.find((one) => one.key === teamKey) || null : null;
  };

  const findRole = (catalogue, roleKey) => {
    for (const kind of catalogue.kinds) {
      for (const team of kind.teams) {
        const role = team.roles.find((one) => one.key === roleKey);
        if (role) return { kind, team, role };
      }
    }
    return null;
  };

  const leftovers = (catalogue, draft) => {
    const team = draft.ready ? teamOf(catalogue, draft.ready.kind, draft.ready.team) : null;
    const taken = rolesIn(draft);
    return team ? team.roles.filter((role) => !taken.has(role.key)) : [];
  };

  const addable = (catalogue, draft) => {
    const taken = rolesIn(draft);
    const own = draft.ready ? draft.ready.kind : null;
    return catalogue.kinds
      .map((kind) => ({ kind, choices: kind.teams.flatMap((team) => team.roles.filter((role) => !taken.has(role.key)).map((role) => ({ team, role }))) }))
      .filter((group) => group.choices.length)
      .sort((a, b) => Number(b.kind.key === own) - Number(a.kind.key === own));
  };

  const isFull = (draft) => draft.helpers.length >= HELPERS_MAX;

  const add = (draft, role, { ownLine = () => '' } = {}) => {
    if (isFull(draft) || rolesIn(draft).has(role.key)) return null;
    const member = memberOf(role, ownLine);
    draft.helpers.push(member);
    return member;
  };

  return { HELPERS_MAX, labelOf, listOf, cardsOf, draftOf, findRole, leftovers, addable, isFull, add };
});
