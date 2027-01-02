const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const { SCHEMA_TYPE } = require("../../Config/schemaType");
const cache = require('../../Config/cache');
const { removeCache } = require("../../utils/commonFunctions");
const { replaceObjectKey } = require("../Auth/helper");
const logger = require('../../Config/loggerConfig.js');
const { chatUnreadKeys } = require('./unreadKeys');

// BUG-020 / #74 fix: the cache writer in `getChats` used
//   `mainChat:${req.headers['companyid']}`
// while the invalidator in `updateMainChat` built a different key from the
// updated *document's* _id via `JSON.parse(JSON.stringify(result))?._id`.
// The two keys never matched, so cache invalidation was a no-op and stale
// chats stuck around until the 3600s TTL expired. Centralise the key
// builder so set/remove use the same shape.
const mainChatCacheKey = (companyId) => `mainChat:${companyId}`;
exports.mainChatCacheKey = mainChatCacheKey;

exports.getChats = async (req, res) => {
    try {
        const chatsObj = {
            type: SCHEMA_TYPE.MAIN_CHATS,
            data: []
        };

        const cacheKey = mainChatCacheKey(req.headers['companyid']);
        let chats = await cache.get(cacheKey);
        let isFromCache = true;
        if (!chats) {
            isFromCache = false;
            chats = await MongoDbCrudOpration(req.headers['companyid'], chatsObj, 'find');

            if (!chats || chats.length === 0) {
                return res.status(404).json({ message: "Chats not found" });
            }

            await cache.set(cacheKey, chats, 3600);
        }
        if (isFromCache) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(cacheKey)
            });
        }

        res.status(200).json(chats);
    } catch (error) {
        // BUG-025 / #79 fix: route via Winston so the message lands in the
        // structured log instead of leaking the stack to stdout.
        logger.error(`Error fetching chats: ${error && error.message ? error.message : error}`);
        res.status(404).json({ message: 'An error occurred while fetching the chats', error: error.message });
    }
}

exports.updateMainChat = (companyId, chatObj) => {
    return new Promise(async (resolve, reject) => {
        try {
            const objSchema = {
                type: SCHEMA_TYPE.MAIN_CHATS,
                data: chatObj
            };
            MongoDbCrudOpration(companyId, objSchema, 'findOneAndUpdate').then(async (result) => {
                // BUG-020 / #74 fix: use the same key the setter uses
                // (`mainChat:${companyId}`). The old key was built from the
                // updated document's `_id`, which never matched the setter's
                // companyId-keyed entry — cache invalidation was a no-op.
                await removeCache(mainChatCacheKey(companyId), true);
                resolve(result);
            })
            .catch((error) => {
                // BUG-025 / #79 fix: route via Winston.
                logger.error(`updateMainChat error: ${error && error.message ? error.message : error}`);
                reject({ message: "An error occurred while updating the main chat.", error: error.message });
            })
        } catch (error) {
            // BUG-025 / #79 fix: route via Winston.
            logger.error(`updateMainChat sync error: ${error && error.message ? error.message : error}`);
            reject({ message: "An error occurred while updating the main chat.", error: error.message });
        }
    });
};

exports.setChats = async (req, res) => {
    try {
        const { findQuery } = req.body;
        const parsed = replaceObjectKey(findQuery, ['objId']);
        const clientFilter = (Array.isArray(parsed) && parsed[0] && typeof parsed[0] === 'object') ? parsed[0] : {};
        // SEC (AHE-3834) — never run the client's query verbatim. Only ever return the
        // CALLER's own main-chat conversations in the requested project: force
        // mainChat + AssigneeUserId=req.uid, and keep only ProjectID + the updatedAt
        // (tab-sync) filter from the request. Matches every legit caller; blocks
        // reading others' DMs or dumping all tasks in the company.
        const safeFilter = { mainChat: true, AssigneeUserId: req.uid };
        if (clientFilter.ProjectID) safeFilter.ProjectID = clientFilter.ProjectID;
        if (clientFilter.updatedAt) safeFilter.updatedAt = clientFilter.updatedAt;
        const setChatsObj = {
            type: SCHEMA_TYPE.TASKS,
            data: [safeFilter]
        };
        // BUG-019 / #73 fix: `setChat = await ...` without a declaration
        // keyword created an implicit global. In non-strict mode that's a
        // cross-request leak vector (the global is shared between
        // concurrent invocations); in strict mode the assignment throws
        // ReferenceError on first call.
        const setChat = await MongoDbCrudOpration(req.headers['companyid'], setChatsObj, 'find');
        res.status(200).json(setChat)
    } catch (error) {
        logger.error('Error getting setChats query:', JSON.stringify(error));
        res.status(400).json({ error: 'Internal Server Error', message: error.message });
    }
}

exports.unreadKeys = async (req, res) => {
    try {
        res.status(200).json({ status: true, data: await chatUnreadKeys(req.headers['companyid'], req.uid) });
    } catch (error) {
        logger.error(`chat unread keys: ${error && error.message ? error.message : error}`);
        res.status(500).json({ status: false, statusText: 'Could not read the chat unread counts.' });
    }
};
