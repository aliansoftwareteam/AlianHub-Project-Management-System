const cache = require("../../../Config/cache");
const { settingsCollectionDocs } = require("../../../Config/collections");
const { SCHEMA_TYPE } = require("../../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../../utils/mongo-handler/mongoQueries");
const { removeCache } = require("../../../utils/commonFunctions");
const { settingsDocUpdateProblem } = require("../settingsDocUpdate");
const logger = require("../../../Config/loggerConfig");
const { grantTrackerToNewRoles } = require("../../DesktopTracker/trackerSeats");

exports.getRoles = async (req,res) => {
    try {
        const roleObj = {
            type: SCHEMA_TYPE.SETTINGS,
            data: [
                {
                    "name":settingsCollectionDocs.ROLES
                }
            ]
        };
        const companyId = req.headers['companyid'];

        const roleCache = `role:${companyId}`;
        let role = await cache.get(roleCache);
        let isFromCache = true;
        if(!role){
            isFromCache = false;
            role =  await MongoDbCrudOpration(companyId, roleObj, 'find');
            await cache.set(roleCache, role, cache.LONG_TTL_SECONDS);
        }
        if (isFromCache) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(roleCache)
            });
        }

        res.status(200).json(role);
    } catch (error) {
        res.status(500).json({ message: "An error occurred while getting the role", error: error.message });
    }
}

exports.updateRole = async(req,res) => {
    try {
        const companyId = req.headers['companyid'];
        const { queryFilter, queryObj } = req.body;

        const problem = settingsDocUpdateProblem(settingsCollectionDocs.ROLES, queryFilter, queryObj);
        if (problem) {
            return res.status(400).json({ status: false, statusText: problem, message: problem });
        }

        let mongoObj = {
            type: SCHEMA_TYPE.SETTINGS,
            data: [
                queryFilter,
                queryObj,
                {
                    upsert: true,
                    returnDocument : 'after'
                }
            ]
        }
        const updateRoles = await MongoDbCrudOpration(companyId, mongoObj, 'findOneAndUpdate');

        if (!updateRoles) {
            return res.status(400).json({ message: "Role not updated" });
        }
        await removeCache(`role:${companyId}`,true);
        const added = queryObj && queryObj.$push && queryObj.$push.settings;
        if (added) {
            const roleKeys = [].concat(added.$each || added).map((role) => role && role.key);
            await grantTrackerToNewRoles(companyId, roleKeys).catch((error) => logger.error(`grantTrackerToNewRoles ${companyId}: ${error.message || error}`));
        }
        return res.status(200).json(updateRoles);
    } catch (error) {
        res.status(500).json({ message: "An error occurred while updating the roles.", error: error.message });
    }
}