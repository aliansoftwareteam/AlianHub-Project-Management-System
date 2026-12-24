/* CommonJS so tests/epic-filter.test.js can require it directly. */
const EPIC_FIELD = 'epicId';
const EPIC_FILTER_TYPE = 'epic';
const NO_EPIC = 'none';
const IS_NOT = ':!=';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const EPIC_FILTER_OPTION = Object.freeze({ value: EPIC_FIELD, name: 'epic', type: EPIC_FILTER_TYPE, filterOn: EPIC_FIELD });
const EPIC_COMPARISONS = Object.freeze([{ value: ':', name: 'Is' }, { value: IS_NOT, name: 'Not_Equals_To' }]);

const allOf = (parts, joiner) => (parts.length === 1 ? parts[0] : { [joiner]: parts });

/* The match for a filter row on the epic. `/api/v1/task/find` turns the ids under `objId` into ObjectIds and throws on
   anything else there, so "No epic" is matched beside it: `null` also matches a task that never had the field. */
function epicCondition(values, comparison) {
    const chosen = Array.isArray(values) ? values.map(String) : [];
    const ids = [...new Set(chosen.filter((value) => OBJECT_ID.test(value)))];
    const none = chosen.includes(NO_EPIC);
    if (!ids.length && !none) return null;
    if (comparison === IS_NOT) {
        return allOf([
            ...(ids.length ? [{ [EPIC_FIELD]: { objId: { $nin: ids } } }] : []),
            ...(none ? [{ [EPIC_FIELD]: { $ne: null } }] : []),
        ], '$and');
    }
    return allOf([
        ...(ids.length ? [{ [EPIC_FIELD]: { objId: { $in: ids } } }] : []),
        ...(none ? [{ [EPIC_FIELD]: null }] : []),
    ], '$or');
}

/* Live epics in their manual order, then archived ones (their tasks keep them), then "No epic". */
function epicFilterValues({ live = [], archived = [] } = {}, t = (key) => key) {
    const row = (epic, name) => ({ finalValue: String(epic._id), name, color: epic.color || '' });
    return [
        ...live.map((epic) => row(epic, epic.name || '')),
        ...archived.map((epic) => ({ ...row(epic, t('Epics.archived_name', { name: epic.name || '' })), archived: true })),
        { finalValue: NO_EPIC, name: t('Epics.no_epic'), none: true },
    ];
}

module.exports = { EPIC_FIELD, EPIC_FILTER_TYPE, EPIC_FILTER_OPTION, EPIC_COMPARISONS, NO_EPIC, IS_NOT, epicCondition, epicFilterValues };
