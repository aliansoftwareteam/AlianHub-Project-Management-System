const { OBJECT_ID } = require('../../renderer/shared');

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ROLE_KEY = /^[a-z0-9]+(-[a-z0-9]+)*\/[a-z0-9]+(-[a-z0-9]+)*$/;
const NAME_MAX = 80;
const SUMMARY_MAX = 280;

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

const roleOf = (role) => {
  const name = text(role && role.name, NAME_MAX);
  if (!name || !ROLE_KEY.test(String(role.key))) return null;
  const agent = role.agent && OBJECT_ID.test(String(role.agent._id)) ? { _id: String(role.agent._id), name: text(role.agent.name, NAME_MAX) || name } : null;
  return { key: role.key, name, summary: text(role.summary, SUMMARY_MAX), agent };
};

/* AlianHub's ready-made teams as the window may show them: known shapes only, every text trimmed to size. */
const catalogueOf = (data) => ({
  kinds: (Array.isArray(data && data.kinds) ? data.kinds : [])
    .filter((kind) => kind && SLUG.test(String(kind.key)))
    .map((kind) => ({
      key: kind.key,
      teams: (Array.isArray(kind.teams) ? kind.teams : [])
        .filter((team) => team && SLUG.test(String(team.key)))
        .map((team) => ({ key: team.key, roles: (Array.isArray(team.roles) ? team.roles : []).map(roleOf).filter(Boolean) }))
        .filter((team) => team.roles.length),
    }))
    .filter((kind) => kind.teams.length),
});

module.exports = { ROLE_KEY, catalogueOf };
