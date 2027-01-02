const cache = require("../../../Config/cache");
const { removeCache } = require("../../../utils/commonFunctions");
const { dbCollections } = require("../../../Config/collections");
const { MongoDbCrudOpration } = require("../../../utils/mongo-handler/mongoQueries");
const { settingsUpdateProblem, SETTINGS_UPDATES } = require("../settingsDocUpdate");
const mongoose = require("mongoose");


/**
 * This endpoint is used to update the security & permissions
 * @param {*} req 
 * @param {*} res 
 * @returns 
 */
exports.updateSecurityPermissions = async (req, res) => {
    try {
        const companyId = req.headers["companyid"];
        const { key,updateObject,type,id } = req.body;

        if (!companyId) {
            return res.status(400).json({
                message: "An error occurred while updating the security & permissions.",
                error: "Company ID is required in headers."
            });
        }
        if(!type){
            return res.status(400).json({message: 'Type is Required'});
        }
        if(type === 'updateOne'){
            if (!(updateObject && Object.keys(updateObject).length) || !(key) || !(id)) {
                return res.status(400).json({message: `${!updateObject ? 'Update Object' : !key ? 'Key' : !id ? 'Id' : '' } is Required`});
            }
        }else{
            return res.status(400).json({message: 'Invalid type'});
        }
        const problem = settingsUpdateProblem(SETTINGS_UPDATES.rule, key, updateObject);
        if (problem) return res.status(400).json({ status: false, message: problem });
        const currentDate = new Date();

        const updateObjectDate = {
            ...updateObject,
            updatedAt: currentDate
        };

        const query = {
            type: dbCollections.RULES,
            data:[
                { _id: new mongoose.Types.ObjectId(id) },
                { [key]: updateObjectDate },
            ]
        };
        const response = await MongoDbCrudOpration(companyId, query, type);
        await removeCache(`rules:${companyId}`);
        // The project list is built from these rules.
        await removeCache(`UserProjectData:${companyId}:`, true);
        // Required here: the tracker seats read the permission guard, which reads this module.
        require("../../DesktopTracker/trackerSeats").releaseSeatsLater(companyId);
        return res.status(200).json(response);
    } catch (error) {
        console.error(`Error updating or inserting security & permissions:`, error);
        return res.status(500).json({
            message: `An error occurred while updating or inserting security & permissions.`,
            error: error.message || error
        });
    }
};

/**
 * This endpoint is used to get the security & permissions
 * @param {*} req 
 * @param {*} res 
 * @returns 
 */
exports.getSecurityPermissions = async (req, res) => {
    try {
        const companyId = req.headers["companyid"];

        if (!companyId) {
            return res.status(400).json({
                message: "An error occurred while getting the security & permissions.",
                error: "Company ID is required in headers."
            });
        }
        const response = await exports.fetchRules(companyId);

        return res.status(200).json(response && response.length ? response : []);
    } catch (error) {
        console.error(`Error getting security & permissions:`, error);
        return res.status(500).json({
            message: `An error occurred while getting security & permissions.`,
            error: error.message || error
        });
    }
}

exports.fetchRules = async (companyId) => {
    const cacheKey = `rules:${companyId}`;
    const cachedValue = await cache.get(cacheKey, { nearSeconds: cache.NEAR_SECONDS });
    if (cachedValue) return JSON.parse(cachedValue);

    const rules = (await MongoDbCrudOpration(companyId, { type: dbCollections.RULES, data: [] }, 'find')) || [];
    // An empty read is never cached: it would fail every permission check closed for that company. Empty means
    // the collection is mid-write or seeding never finished, both of which resolve on their own.
    if (rules.length) await cache.set(cacheKey, JSON.stringify(rules), cache.LONG_TTL_SECONDS);
    return rules;
};
