const cache = require("../../../Config/cache");
const { removeCache } = require("../../../utils/commonFunctions");
const { dbCollections } = require("../../../Config/collections");
const { MongoDbCrudOpration } = require("../../../utils/mongo-handler/mongoQueries");
const mongoose = require("mongoose");
const { ensureNotificationDefaults } = require("../../notification/defaults");
const { ensureCommentNoticeItems } = require("../../Comments/helpers/noticeItems");
const { ensureDocNoticeSection } = require("../../notification/docNotices");
const { ensureGoalNoticeSection } = require("../../notification/goalNotices");

const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;

exports.updateNotifications = async (req, res) => {
    try {
        const { id,key,valueToUpdate,fieldToUpdate,elementKey,userId } = req.body;
        const companyId = req.headers["companyid"];
        if (!companyId) {
            return res.status(400).json({
                message: "An error occurred while updating the notifications.",
                error: "Company ID is required in headers."
            });
        }
        if (!id || !key || !fieldToUpdate || !elementKey || !userId) {
            return res.status(400).json({
                message: "An error occurred while updating the notifications.",
                error: "Id, Key,FieldToUpdate,ElementKey and UserId are required."
            });
        }

        const allowedKeys = ["id","key","fieldToUpdate","elementKey","valueToUpdate","userId","refreshToken"];
        const invalidKeys = Object.keys(req.body).filter((key) => !allowedKeys.includes(key));
        if (invalidKeys.length > 0) {
            return res.status(400).json({
                message: "An error occurred while updating the notifications.",
                error: `Invalid keys provided: ${invalidKeys.join(", ")}. Only the following keys are allowed: ${allowedKeys.join(", ")}.`
            });
        }

        if (String(userId) !== String(req.uid || '')) {
            return res.status(403).json({
                status: false,
                statusText: "You can only change your own notification settings.",
                message: "Forbidden"
            });
        }

        const query = {
            type: dbCollections.NOTIFICATIONS_SETTINGS,
            data: [
                { _id: new mongoose.Types.ObjectId(id), userId: String(userId) },
                { $set: { [`${key}.items.$[element].${fieldToUpdate}`]: valueToUpdate } },
                { arrayFilters: [{ "element.key": elementKey }] }
            ]
        };

        const response = await MongoDbCrudOpration(companyId, query, "updateOne");
        await removeCache(`notification:${userId}:${companyId}`);
        return res.status(200).json(response);
    } catch (error) {
        console.error("Error updating notifications:", error);
        return res.status(500).json({
            message: "An error occurred while updating the notifications.",
            error: error.message || error
        });
    }
};

exports.getNotifications = async (req, res) => {
    try {
        const companyId = req.headers["companyid"];
        const { id } = req.params;
        if (!companyId || !id) {
            return res.status(400).json({
                message: "An error occurred while getting the notifications.",
                error: "Company ID and User Id is required."
            });
        }
        if (!OBJECT_ID_RE.test(id)) {
            return res.status(400).json({ status: false, message: "A valid user id is required." });
        }
        if (id !== String(req.uid || "")) {
            return res.status(403).json({ status: false, message: "You can only read your own notification settings." });
        }

        await ensureCommentNoticeItems(companyId, [id]);
        await ensureDocNoticeSection(companyId, [id]);
        await ensureGoalNoticeSection(companyId, [id]);
        const cacheKey = `notification:${id}:${companyId}`;
        const value = await cache.get(cacheKey);

        if (value) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(cacheKey)
            });
            return res.status(200).json(JSON.parse(value));
        }

        const query = {
            type: dbCollections.NOTIFICATIONS_SETTINGS,
            data: [
                {
                    "userId":id
                }
            ]
        };

        const response = (await MongoDbCrudOpration(companyId, query, "findOne")) || (await ensureNotificationDefaults(companyId, id));
        await cache.set( cacheKey, JSON.stringify(response || {}), cache.LONG_TTL_SECONDS );
        return res.status(200).json(response || {});
    } catch (error) {
        console.error("Error getting notifications:", error);
        return res.status(500).json({
            message: "An error occurred while getting the notifications.",
            error: error.message || error
        });
    }
};
