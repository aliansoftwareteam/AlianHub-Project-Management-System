const NAME_MAX = 80;
const DESCRIPTION_MAX = 1000;
const SKILLS_MAX = 20;
const TEAM_DESCRIPTION_MAX = 500;
const SKILL_KEY = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const ACTIONS_MAX = 40;

/* A skill as AlianHub stores it on an agent; one switched off stays named, as AlianHub's own editor keeps it. Actions are sent back as they came. */
const skillOf = (skill) => {
  const key = skill && typeof skill.key === 'string' ? skill.key : '';
  if (!SKILL_KEY.test(key)) return null;
  const name = typeof skill.name === 'string' && skill.name.trim() ? skill.name.trim().slice(0, NAME_MAX) : key;
  const kept = { key, name, enabled: skill.enabled !== false };
  if (Array.isArray(skill.actions)) kept.actions = skill.actions.filter((action) => typeof action === 'string').slice(0, ACTIONS_MAX);
  return kept;
};

/* What the window may ask AlianHub to change on an agent, checked as AlianHub checks it; null when anything is wrong. */
const agentPatchOf = (body) => {
  if (!body || typeof body !== 'object') return null;
  const patch = {};
  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > NAME_MAX) return null;
    patch.name = name;
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.trim().length > DESCRIPTION_MAX) return null;
    patch.description = body.description.trim();
  }
  if (body.skills !== undefined) {
    if (!Array.isArray(body.skills) || body.skills.length > SKILLS_MAX) return null;
    const skills = body.skills.map(skillOf);
    if (skills.some((skill) => !skill) || new Set(skills.map((skill) => skill.key)).size !== skills.length) return null;
    patch.skills = skills;
  }
  return Object.keys(patch).length ? patch : null;
};

const teamPatchOf = (body) => {
  if (!body || typeof body !== 'object' || typeof body.description !== 'string') return null;
  const description = body.description.trim();
  return description.length <= TEAM_DESCRIPTION_MAX ? { description } : null;
};

module.exports = { NAME_MAX, DESCRIPTION_MAX, SKILLS_MAX, TEAM_DESCRIPTION_MAX, agentPatchOf, teamPatchOf };
