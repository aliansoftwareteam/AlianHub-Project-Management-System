const cache = require("../../../Config/cache");
const { removeCache } = require("../../../utils/commonFunctions");
const { dbCollections,settingsCollectionDocs } = require("../../../Config/collections");
const { MongoDbCrudOpration } = require("../../../utils/mongo-handler/mongoQueries");
const { settingsUpdateProblem, SETTINGS_UPDATES } = require("../settingsDocUpdate");

exports.getFileExtensions = async (req, res) => {
    try {
        const companyId = req.headers["companyid"];
        if (!companyId) {
            return res.status(400).json({
                message: "An error occurred while getting the file extensions.",
                error: "Company ID is required in headers."
            });
        }
        const cacheKey = `fileExtensions:${companyId}`;
        const value = await cache.get(cacheKey);

        if (value) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(cacheKey)
            });
            return res.status(200).json(JSON.parse(value));
        }

        const query = {
            type: dbCollections.SETTINGS,
            data: [
                { name: settingsCollectionDocs.ALLOWED_FILE_EXTENSION }
            ]
        };

        const response = await MongoDbCrudOpration(companyId, query, "find");
        await cache.set( cacheKey, JSON.stringify(response && response.length ? response : []), cache.LONG_TTL_SECONDS );
        return res.status(200).json(response);
    } catch (error) {
        console.error("Error getting file extensions:", error);
        return res.status(500).json({
            message: "An error occurred while getting the file extensions.",
            error: error.message || error
        });
    }
};

exports.updateFileExtensions = async (req, res) => {
    try {
        const companyId = req.headers["companyid"];
        const { key, updateObject } = req.body;

        if (!companyId) {
            return res.status(400).json({
                message: "An error occurred while getting the file extensions.",
                error: "Company ID is required in headers."
            });
        }
        if (!updateObject) {
            return res.status(400).json({
                message: "Update object is required.",
            });
        }
        if (!key) {
            return res.status(400).json({
                message: "Key is required.",
            });
        }

        const problem = settingsUpdateProblem(SETTINGS_UPDATES.catalogue, key, updateObject);
        if (problem) return res.status(400).json({ status: false, message: problem });

        const queryObject = [
            { name: settingsCollectionDocs.ALLOWED_FILE_EXTENSION },
            { [key]: updateObject },
            { $set: {updatedAt: new Date()} }
        ];

        const query = {
            type: dbCollections.SETTINGS,
            data: queryObject
        };

        const response = await MongoDbCrudOpration(companyId, query, "updateOne");
        await removeCache(`fileExtensions:${companyId}`);
        return res.status(200).json(response);
    } catch (error) {
        console.error("Error updating file extensions:", error);
        return res.status(500).json({
            message: "An error occurred while updating the file extensions.",
            error: error.message || error
        });
    }
};