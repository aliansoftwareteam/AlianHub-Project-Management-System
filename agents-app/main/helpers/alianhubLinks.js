const { OBJECT_ID } = require('../../renderer/shared');
const Skills = require('../../renderer/skills');

const APP_KEY = /^[a-z0-9][a-z0-9_.:-]{0,99}$/i;

/* Places in AlianHub's own web app that the app's "Open in AlianHub" buttons lead to; `id` is the shape a place's id must have. */
const PLACES = Object.freeze({
  inbox: { path: (companyId) => `#/${companyId}/inbox?tab=approval` },
  agent: { id: OBJECT_ID, path: (companyId, id) => `#/${companyId}/ai/agent/${id}` },
  app: { id: APP_KEY, path: (companyId, key) => `#/${companyId}/ai/customize/connectors/${encodeURIComponent(key)}` },
  connectors: { path: (companyId) => `#/${companyId}/ai/customize?tab=connectors` },
  skill: { id: Skills.KEY, path: (companyId, key) => `#/${companyId}/ai/skills?skill=${encodeURIComponent(key)}` },
});

/* The address of a place in AlianHub, or null when the place, its id, the company or the workspace is not right. */
const alianhubLink = (place, { workspace, companyId, id } = {}) => {
  if (typeof place !== 'string' || !Object.prototype.hasOwnProperty.call(PLACES, place)) return null;
  const { id: idShape, path } = PLACES[place];
  const placeId = typeof id === 'string' ? id : '';
  if (idShape && !idShape.test(placeId)) return null;
  if (!OBJECT_ID.test(String(companyId || ''))) return null;
  let base;
  try {
    base = new URL(String(workspace || ''));
  } catch {
    return null;
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') return null;
  return `${base.origin}${base.pathname.replace(/\/+$/, '')}/${path(companyId, placeId)}`;
};

module.exports = { alianhubLink };
