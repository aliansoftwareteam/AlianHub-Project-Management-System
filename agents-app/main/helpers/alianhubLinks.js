const OBJECT_ID = /^[a-f0-9]{24}$/i;

/* Places in AlianHub's own web app that the app's "Open in AlianHub" buttons lead to. */
const PLACES = Object.freeze({
  inbox: (companyId) => `#/${companyId}/inbox?tab=approval`,
});

/* The address of a place in AlianHub, or null when the place, the company or the workspace is not right. */
const alianhubLink = (place, { workspace, companyId } = {}) => {
  if (typeof place !== 'string' || !Object.prototype.hasOwnProperty.call(PLACES, place)) return null;
  if (!OBJECT_ID.test(String(companyId || ''))) return null;
  let base;
  try {
    base = new URL(String(workspace || ''));
  } catch {
    return null;
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') return null;
  return `${base.origin}${base.pathname.replace(/\/+$/, '')}/${PLACES[place](companyId)}`;
};

module.exports = { PLACES, alianhubLink };
