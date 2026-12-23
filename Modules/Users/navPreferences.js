const mongoose = require("mongoose");
const logger = require("../../Config/loggerConfig");
const { SCHEMA_TYPE } = require("../../Config/schemaType.js");
const { removeCache } = require("../../utils/commonFunctions.js");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries.js");
const { sanitizeNavPreferences } = require("./helpers/navPreferencesRules.js");

const refuse = (res, code, message) => res.status(code).json({ status: false, statusText: message, message });

exports.updateOwnNavPreferences = async (req, res) => {
    if (!req.uid) return refuse(res, 401, "Unauthorized");
    const checked = sanitizeNavPreferences(req.body);
    if (!checked.ok) return refuse(res, 400, checked.error);

    try {
        const updated = await MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, {
            type: SCHEMA_TYPE.USERS,
            data: [{ _id: new mongoose.Types.ObjectId(String(req.uid)) }, checked.update, { returnDocument: "after" }]
        }, "findOneAndUpdate");
        if (!updated) return refuse(res, 404, "User not found");
        await removeCache(`UserData:${req.uid}`);
        await removeCache("UserAllData:", true);
        const stored = JSON.parse(JSON.stringify(updated.navPreferences || {}));
        const data = { pinned: stored.pinned || [], ...(stored.mode ? { mode: stored.mode } : {}) };
        return res.status(200).json({ status: true, statusText: "Navigation saved", data });
    } catch (error) {
        logger.error(`updateOwnNavPreferences: ${error.message || error}`);
        return refuse(res, 400, "Navigation not saved");
    }
};
