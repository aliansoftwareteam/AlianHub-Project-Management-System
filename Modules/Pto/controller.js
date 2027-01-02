const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { removeCache } = require('../../utils/commonFunctions');
const logger = require('../../Config/loggerConfig');
const R = require('./helpers/ptoRules');
const { companyWeekendDays } = require('../Company/helpers/companyWeek');
const { createNotificationsBody } = require('../notification/prepare-notification-data/controllerV2');
const sendMail = require('../service.js');

const { sessionTenantOf, TenantError } = require('../../Config/tenant');
const { nonMembersOf, NOT_A_MEMBER } = require('../../Config/companyMembers');
const { personDecides } = require('../Agents/personDecides');
const failed = (res, where, e) => {
    if (e instanceof TenantError) return res.status(e.statusCode).json({ status: false, statusText: e.message });
    logger.error(`${where}: ${e.message}`);
    return res.status(500).json({ status: false, statusText: e.message });
};
const audit = (req, entry) => { try { require('../Audit/recorder').recordAuditFromReq(req, entry); } catch (e) { /* best-effort */ } };

// Best-effort: notify the requester when their leave is approved/rejected — an
// in-app notification (bell, real-time via the globalNotification socket event)
// plus a plain email. Wrapped so a notify/email failure never blocks the
// approve/reject response. The templated email pipeline is task/project-only,
// so we send a simple standalone email via the low-level mailer.
const notifyPtoDecision = async (req, companyId, entry, status) => {
    const toId = (v) => (mongoose.Types.ObjectId.isValid(String(v)) ? new mongoose.Types.ObjectId(String(v)) : null);
    const ids = [entry.userId, req.uid].map(toId).filter(Boolean);
    const users = ids.length ? await MongoDbCrudOpration('global', {
        type: SCHEMA_TYPE.USERS,
        data: [{ _id: { $in: ids } }, { Employee_Name: 1, Employee_FName: 1, Employee_LName: 1, Employee_Email: 1 }],
    }, 'find').catch(() => []) : [];
    const nameOf = (u) => (u && (u.Employee_Name || `${u.Employee_FName || ''} ${u.Employee_LName || ''}`.trim() || u.Employee_Email)) || '';
    const requester = (users || []).find((u) => String(u._id) === String(entry.userId));
    const approver = (users || []).find((u) => String(u._id) === String(req.uid));
    const fmtD = (d) => { try { return new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC' }); } catch (e) { return ''; } };
    const t = String(entry.type || 'casual');
    const typeLabel = `${t.charAt(0).toUpperCase()}${t.slice(1)} Leave`;
    const range = fmtD(entry.startDate) + (String(entry.startDate) !== String(entry.endDate) ? ` - ${fmtD(entry.endDate)}` : '');
    const verb = status === 'approved' ? 'approved' : 'rejected';
    const message = `Your ${typeLabel} (${range}) was ${verb}${approver ? ` by ${nameOf(approver)}` : ''}.`;

    // In-app notification for the requester (creates + emits globalNotification).
    try {
        await createNotificationsBody({
            createdAt: new Date(), updatedAt: new Date(),
            key: 'pto_status', type: 'pto', message,
            userId: String(req.uid),
            assigneeUsers: [String(entry.userId)], notSeen: [String(entry.userId)],
            isSelected: false, companyId: String(companyId),
            changeType: status, changeData: { ptoId: String(entry._id) },
        });
    } catch (e) { logger.error(`notifyPtoDecision in-app: ${e.message}`); }

    // Standalone email (SMTP-dependent; no-op where mail isn't configured).
    try {
        const email = requester && requester.Employee_Email;
        if (email) {
            const html = R.decisionEmailHtml({ name: nameOf(requester), message });
            await new Promise((resolve) => sendMail.SendNotificationEmail(`Time off ${verb}`, html, [email], true, () => resolve()));
        }
    } catch (e) { logger.error(`notifyPtoDecision email: ${e.message}`); }
};

// POST /api/v1/pto — create a PTO entry. A member creates their own (pending);
// owner/admin may create for another user and/or set status (e.g. auto-approve).
exports.createPto = async (req, res) => {
    try {
        const companyId = sessionTenantOf(req);
        const roleType = await getRoleType(companyId, req.uid);
        const privileged = isPrivileged(roleType);
        const body = req.body || {};
        const targetUser = privileged && body.userId ? String(body.userId) : String(req.uid);
        const decidesForSomeone = privileged && (targetUser !== String(req.uid) || (body.status && body.status !== 'pending'));
        if (decidesForSomeone && !(await personDecides(req, res, 'pto.decide'))) return undefined;
        if (targetUser !== String(req.uid) && (await nonMembersOf(companyId, [targetUser])).length) {
            return res.status(400).json({ status: false, statusText: NOT_A_MEMBER });
        }
        const status = privileged && body.status ? body.status : 'pending';
        const check = R.validatePtoEntry({ ...body, userId: targetUser, status });
        if (!check.valid) return res.status(400).json({ status: false, statusText: check.errors.join('; ') });
        const data = { ...check.value, createdBy: String(req.uid || ''), deletedStatusKey: 0 };
        if (check.value.status === 'approved') data.approvedBy = String(req.uid || '');
        const saved = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PTO_ENTRIES, data }, 'save');
        await removeCache(`pto:${companyId}`);
        audit(req, { action: 'pto.create', entityType: 'pto', entityId: String(saved._id), meta: { type: data.type, userId: targetUser } });
        return res.status(201).json({ status: true, statusText: 'PTO entry created.', data: saved });
    } catch (e) { return failed(res, 'createPto', e); }
};

// GET /api/v1/pto?userId=&from=&to=&status= — list (calendar feed). A member sees
// their own; owner/admin see everyone (optionally filtered by userId).
exports.listPto = async (req, res) => {
    try {
        const companyId = sessionTenantOf(req);
        const roleType = await getRoleType(companyId, req.uid);
        const privileged = isPrivileged(roleType);
        const q = req.query || {};
        const match = { deletedStatusKey: { $ne: 1 } };
        if (privileged) { if (q.userId) match.userId = String(q.userId); }
        else { match.userId = String(req.uid); }
        if (q.status) match.status = String(q.status);
        if (q.type) match.type = String(q.type);
        if (q.from || q.to) {
            const and = [];
            if (q.to) and.push({ startDate: { $lte: new Date(q.to) } });
            if (q.from) and.push({ endDate: { $gte: new Date(q.from) } });
            if (and.length) match.$and = and;
        }

        // Member search (owner/admin only) — entries store userId; names live in
        // the GLOBAL users db. Resolve users whose name/email match the term →
        // userIds, then filter. Non-admins only ever see their own rows.
        const search = privileged && q.search ? String(q.search).trim() : '';
        if (search) {
            const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            const matched = await MongoDbCrudOpration('global', {
                type: SCHEMA_TYPE.USERS,
                data: [{ $or: [{ Employee_Name: rx }, { Employee_FName: rx }, { Employee_LName: rx }, { Employee_Email: rx }] }, { _id: 1 }],
            }, 'find').catch(() => []);
            const searchIds = (matched || []).map((u) => String(u._id));
            if (typeof match.userId === 'string') {
                if (!searchIds.includes(match.userId)) match.userId = '__none__';
            } else {
                match.userId = { $in: searchIds.length ? searchIds : ['__none__'] };
            }
        }

        // Pagination — 10 per page by default (max 50) so large histories batch.
        const pageSize = Math.min(Math.max(Number(q.pageSize) || 10, 1), 50);
        const page = Math.max(Number(q.page) || 1, 1);
        const total = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES, data: [match],
        }, 'countDocuments').catch(() => 0);
        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES,
            data: [match, {}, { sort: { startDate: -1 }, skip: (page - 1) * pageSize, limit: pageSize }],
        }, 'find');
        // Attach the requester's display name so the admin Team view shows WHO applied —
        // entries store only userId, and users live in the GLOBAL db. (AHE-3804)
        const ids = [...new Set((rows || []).map((r) => String(r.userId)).filter((v) => mongoose.Types.ObjectId.isValid(v)))];
        const users = ids.length ? await MongoDbCrudOpration('global', {
            type: SCHEMA_TYPE.USERS,
            data: [{ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } }, { Employee_Name: 1, Employee_FName: 1, Employee_LName: 1, Employee_Email: 1 }],
        }, 'find').catch(() => []) : [];
        const nameById = {};
        for (const u of (users || [])) {
            nameById[String(u._id)] = u.Employee_Name || `${u.Employee_FName || ''} ${u.Employee_LName || ''}`.trim() || u.Employee_Email || '';
        }
        const weekendDays = await companyWeekendDays(companyId);
        const data = (rows || []).map((r) => {
            const o = typeof r.toObject === 'function' ? r.toObject() : r;
            // totalDays = working days in the entry's range × (hoursPerDay / full day),
            // so a half-day entry reads as 0.5 (drives the "Total Days" column).
            // createdAt: use the stored value, else derive it from the _id timestamp.
            const createdAt = o.createdAt || new Date(parseInt(String(o._id).substring(0, 8), 16) * 1000);
            return { ...o, userName: nameById[String(o.userId)] || '', totalDays: R.leaveDays(o, R.DEFAULT_HOURS_PER_DAY, weekendDays), createdAt };
        });
        return res.json({ status: true, data, total, page, pageSize });
    } catch (e) { return failed(res, 'listPto', e); }
};

// PUT /api/v1/pto/:id/status — approve / reject (owner/admin only).
exports.updatePtoStatus = async (req, res) => {
    try {
        if (!(await personDecides(req, res, 'pto.decide'))) return undefined;
        const companyId = sessionTenantOf(req);
        const roleType = await getRoleType(companyId, req.uid);
        if (!isPrivileged(roleType)) return res.status(403).json({ status: false, statusText: 'Owner/admin only.' });
        const status = String(req.body.status || '');
        if (!R.PTO_STATUS.includes(status)) return res.status(400).json({ status: false, statusText: 'Invalid status.' });
        const id = req.params.id;
        const updated = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES,
            data: [{ _id: new mongoose.Types.ObjectId(String(id)) }, { $set: { status, approvedBy: String(req.uid || ''), decisionReason: String(req.body.reason || '').slice(0, 500) } }, { returnDocument: 'after' }],
        }, 'findOneAndUpdate');
        if (!updated) return res.status(404).json({ status: false, statusText: 'Not found.' });
        await removeCache(`pto:${companyId}`);
        audit(req, { action: `pto.${status}`, entityType: 'pto', entityId: String(id) });
        // Notify the requester (in-app + email) — best-effort, never blocks.
        if (status === 'approved' || status === 'rejected') {
            notifyPtoDecision(req, companyId, updated, status).catch((e) => logger.error(`notifyPtoDecision: ${e.message}`));
        }
        return res.json({ status: true, statusText: `PTO ${status}.`, data: updated });
    } catch (e) { return failed(res, 'updatePtoStatus', e); }
};

// DELETE /api/v1/pto/:id — soft-delete. The entry's owner, or any owner/admin.
exports.deletePto = async (req, res) => {
    try {
        const companyId = sessionTenantOf(req);
        const roleType = await getRoleType(companyId, req.uid);
        const privileged = isPrivileged(roleType);
        const id = req.params.id;
        const entry = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES, data: [{ _id: new mongoose.Types.ObjectId(String(id)) }],
        }, 'findOne');
        if (!entry) return res.status(404).json({ status: false, statusText: 'Not found.' });
        // An approved leave is committed — it can't be deleted by anyone.
        if (String(entry.status) === 'approved') {
            return res.status(400).json({ status: false, statusText: 'An approved time-off entry cannot be deleted.' });
        }
        if (!privileged && String(entry.userId) !== String(req.uid)) {
            return res.status(403).json({ status: false, statusText: 'You can only remove your own time off.' });
        }
        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES,
            data: [{ _id: new mongoose.Types.ObjectId(String(id)) }, { $set: { deletedStatusKey: 1 } }],
        }, 'updateOne');
        await removeCache(`pto:${companyId}`);
        return res.json({ status: true, statusText: 'PTO entry removed.' });
    } catch (e) { return failed(res, 'deletePto', e); }
};

// GET /api/v1/pto/capacity?userId=&from=&to=&hoursPerDay= — available capacity for
// a user over a range, with APPROVED PTO subtracted. This is the SEC-08 done-when:
// PTO entries reduce a user's available capacity (feeds REP-06 capacity planning).
exports.getCapacity = async (req, res) => {
    try {
        const companyId = sessionTenantOf(req);
        const roleType = await getRoleType(companyId, req.uid);
        const privileged = isPrivileged(roleType);
        const q = req.query || {};
        const userId = privileged && q.userId ? String(q.userId) : String(req.uid);
        if (!q.from || !q.to) return res.status(400).json({ status: false, statusText: 'from and to are required.' });
        const workingHoursPerDay = Number(q.hoursPerDay) > 0 ? Number(q.hoursPerDay) : R.DEFAULT_HOURS_PER_DAY;
        const entries = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PTO_ENTRIES,
            data: [{
                userId, status: 'approved', deletedStatusKey: { $ne: 1 },
                startDate: { $lte: new Date(q.to) }, endDate: { $gte: new Date(q.from) },
            }],
        }, 'find');
        const capacity = R.computeAvailableCapacity({
            rangeStart: q.from, rangeEnd: q.to, ptoEntries: entries || [], workingHoursPerDay,
            weekendDays: await companyWeekendDays(companyId),
        });
        return res.json({ status: true, data: { userId, from: q.from, to: q.to, ...capacity } });
    } catch (e) { return failed(res, 'getCapacity', e); }
};
