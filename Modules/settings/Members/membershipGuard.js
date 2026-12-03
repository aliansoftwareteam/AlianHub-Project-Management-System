const mongoose = require('mongoose');
const { getRoleType, isPrivileged, ROLE_OWNER } = require('../../../Config/permissionGuard');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { linkTokenAccepted } = require('../../Auth/controller/invitationPreview');
const logger = require('../../../Config/loggerConfig');

const { SEAT_PENDING: PENDING, SEAT_ACTIVE: ACTIVE, SEAT_CANCELLED: CANCELLED } = require('../../../Config/seatStatus');
const SELF_SERVICE_FIELDS = Object.freeze(['dashboardLocked']);
const FIXED_FIELDS = Object.freeze(['_id', 'userId', 'companyId', 'userEmail', 'linkId', 'legacyId', 'demo', 'createdAt', 'updatedAt']);
const INVITATION_FIELDS = Object.freeze(['userId', 'status']);

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const allowed = Object.freeze({ ok: true });
const refuse = (statusText, code = 403) => ({ ok: false, code, statusText });
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const rootOf = (field) => String(field).split('.')[0];
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// An admin may make or invite another admin; only an owner may make or invite an owner.
const grantsOwner = (roleType) => Number(roleType) === ROLE_OWNER;

const judgeMemberUpdate = ({ callerId, callerRole, target, data, activeOwners }) => {
    const fields = Object.keys(data);
    if (fields.some((field) => field.startsWith('$'))) return refuse('Member fields cannot be update operators.', 400);
    const roots = fields.map(rootOf);
    if (roots.some((field) => FIXED_FIELDS.includes(field))) return refuse('The account or company a membership belongs to cannot be changed.');

    const isSelf = String(target.userId || '') === String(callerId || '');
    if (!isPrivileged(callerRole)) {
        if (!isSelf) return refuse('Only an owner or an admin can change another member.');
        if (roots.some((field) => !SELF_SERVICE_FIELDS.includes(field))) return refuse('You can only change your own preferences here.');
        return allowed;
    }

    const nextRole = has(data, 'roleType') ? Number(data.roleType) : target.roleType;
    if (!Number.isInteger(nextRole) || nextRole < 0) return refuse('That role does not exist.', 400);
    const changesRole = nextRole !== target.roleType;
    const removes = data.isDelete === true || (has(data, 'status') && Number(data.status) === CANCELLED);
    const changesSeat = removes
        || (has(data, 'status') && Number(data.status) !== target.status)
        || (has(data, 'isDelete') && Boolean(data.isDelete) !== Boolean(target.isDelete));

    if (changesRole && isSelf) return refuse('Nobody can change their own role.');
    if ((changesRole || changesSeat) && target.roleType === ROLE_OWNER && callerRole !== ROLE_OWNER) return refuse('Only an owner can change another owner.');
    if (changesRole && grantsOwner(nextRole) && callerRole !== ROLE_OWNER) return refuse('Only an owner can grant the owner role.');
    const holdsSeat = target.status === ACTIVE && target.isDelete !== true;
    if (target.roleType === ROLE_OWNER && holdsSeat && ((changesRole && nextRole !== ROLE_OWNER) || removes) && activeOwners <= 1) {
        return refuse('The last owner cannot be demoted or removed.');
    }
    return allowed;
};

const acceptanceShapeRefusal = (callerId, data) => {
    if (Object.keys(data).some((field) => !INVITATION_FIELDS.includes(field))) return refuse('Accepting an invitation only links your account to it.');
    if (has(data, 'userId') && String(data.userId) !== String(callerId)) return refuse('An invitation can only be linked to your own account.');
    if (has(data, 'status') && Number(data.status) !== ACTIVE) return refuse('Accepting an invitation can only activate it.');
    return null;
};

/* Accepting an invitation links the caller's own account and activates the seat; the role is whatever the invitation stored.
 * Only a pending one: once an admin has withdrawn, removed or deactivated the seat, accepting again would undo that.
 * Only with its link (#908): a missing or wrong token gets the same answer as a seat that is no longer pending. */
const judgeInvitationAcceptance = ({ callerId, callerEmail, invite, data, linkId }) => {
    const shape = acceptanceShapeRefusal(callerId, data);
    if (shape) return shape;
    if (invite.isDelete === true || Number(invite.status) !== PENDING || !linkTokenAccepted(invite.linkId, linkId)) {
        return refuse('That invitation is no longer valid.');
    }
    const linkedToCaller = Boolean(invite.userId) && String(invite.userId) === String(callerId);
    const sentToCaller = Boolean(callerEmail) && String(invite.userEmail || '').toLowerCase() === String(callerEmail).toLowerCase();
    if (!linkedToCaller && !sentToCaller) return refuse('That invitation was sent to someone else.');
    return allowed;
};

/*
 * For the root-members route guard. The invitee holds no seat yet and Invitation.vue sends no company header,
 * so no permission key can answer; the handler checks the invitation is the caller's.
 */
const isOwnInvitationAcceptance = (req) => {
    const { id, data, companyId } = (req && req.body) || {};
    const callerId = String((req && req.uid) || '');
    return [id, companyId, callerId].every((value) => OBJECT_ID.test(String(value || '')))
        && isPlainObject(data) && acceptanceShapeRefusal(callerId, data) === null;
};

/* For the members route guard: the self-service branch of judgeMemberUpdate, which needs no member-list permission. */
const isOwnPreferenceUpdate = async (req) => {
    const { id, data } = (req && req.body) || {};
    const companyId = String((req && req.headers && req.headers['companyid']) || '');
    const callerId = String((req && req.uid) || '');
    if (![id, companyId, callerId].every((value) => OBJECT_ID.test(String(value || ''))) || !isPlainObject(data)) return false;
    if (Object.keys(data).some((field) => !SELF_SERVICE_FIELDS.includes(rootOf(field)))) return false;
    const target = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.COMPANY_USERS,
        data: [{ _id: new mongoose.Types.ObjectId(String(id)) }],
    }, 'findOne');
    return Boolean(target) && judgeMemberUpdate({ callerId, callerRole: null, target, data, activeOwners: 0 }).ok;
};

const grantRefusal = (callerRole, roles) => {
    if (!isPrivileged(callerRole)) return 'Only an owner or an admin can invite members.';
    if (roles.some(grantsOwner) && callerRole !== ROLE_OWNER) return 'Only an owner can invite an owner.';
    return '';
};

const forbid = (res, statusText) => res.status(403).json({ status: false, statusText, message: 'Forbidden' });

const guardGrants = (rowsOf) => async (req, res, next) => {
    try {
        const companyId = String(req.headers['companyid'] || '');
        const invitations = rowsOf(req.body || {});
        if (invitations.some((row) => row && row.companyId !== undefined && String(row.companyId) !== companyId)) {
            return forbid(res, 'Invitations can only be sent into your current company.');
        }
        const refusal = grantRefusal(await getRoleType(companyId, req.uid), invitations.map((row) => row && row.role));
        return refusal ? forbid(res, refusal) : next();
    } catch (error) {
        logger.error(`membership guard: ${error.message || error}`);
        return forbid(res, 'Permission check failed.');
    }
};

const guardInvitation = guardGrants((body) => [body]);
const guardUserImport = guardGrants((body) => (Array.isArray(body.users) ? body.users : []));

/* An invitation row carries the invitee's account id when the address is already registered
 * somewhere. Until the seat is accepted that id is not the company's to see. */
const memberRowView = (row) => {
    if (!row || typeof row !== 'object') return row;
    const plain = JSON.parse(JSON.stringify(row));
    if (Number(plain.status) === ACTIVE) return plain;
    const { userId, ...rest } = plain;
    return rest;
};

module.exports = {
    SELF_SERVICE_FIELDS,
    memberRowView,
    judgeMemberUpdate,
    judgeInvitationAcceptance,
    isOwnInvitationAcceptance,
    isOwnPreferenceUpdate,
    guardInvitation,
    guardUserImport,
};
