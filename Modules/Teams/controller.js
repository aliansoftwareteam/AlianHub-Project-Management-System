const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const cache = require('../../Config/cache');
const { removeCache } = require("../../utils/commonFunctions");
const { teamsCachePrefix, teamsListKey } = require("./cacheKeys");
const { newTeamFrom, teamUpdateFrom, teamIdFrom, TeamWriteError } = require("./teamWrites");

const refuseWrite = (res, error) => res.status(400).json({ status: false, statusText: error.message, message: error.message });

exports.getTeams = async(req,res) => {
    try {
        const companyId = req.headers['companyid'];
        const teamsObj = {
            type: SCHEMA_TYPE.TEAMS_MANAGEMENT,
            data: []
        };

        const teamCache = teamsListKey(companyId);
        let teams = await cache.get(teamCache);
        let isFromCache = true;
        if(!teams){
            isFromCache = false;
            teams =  await MongoDbCrudOpration(companyId, teamsObj, 'find');
            await cache.set(teamCache, teams, cache.LONG_TTL_SECONDS);
        }

        if (isFromCache) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(teamCache)
            });
        }

        res.status(200).json(teams);
    } catch (error) {
        res.status(500).json({ message: "An error occurred while fetching the teams", error: error.message });
    }
}

exports.addTeam = async (req,res) => {
    try {
        const saveObj = {
            type: SCHEMA_TYPE.TEAMS_MANAGEMENT,
            data: await newTeamFrom(req.headers['companyid'], req.body)
        };

        const response = await MongoDbCrudOpration(req.headers['companyid'], saveObj, "save");
        if (!response) {
            return res.status(400).json({ message: "Teams not added" });
        }
        await removeCache(teamsCachePrefix(req.headers['companyid']), true);
        return res.status(200).json(response);
    } catch (error) {
        if (error instanceof TeamWriteError) return refuseWrite(res, error);
        res.status(500).json({ message: "An error occurred while creating the teams", error: error.message });
    }
}

exports.updateTeam = async(req,res) => {
    try {
        const teamId = teamIdFrom(req.body.id);
        const update = await teamUpdateFrom(req.headers['companyid'], req.body);

        let data =  [
            { _id: teamId },
            update,
            {
                returnDocument : 'after'
            }
        ]

        let mongoObj = {
            type: SCHEMA_TYPE.TEAMS_MANAGEMENT,
            data: data
        }
        const team = await MongoDbCrudOpration(req.headers['companyid'], mongoObj, 'findOneAndUpdate');

        if (!team) {
            return res.status(400).json({ message: "Team not updated" });
        }
        await removeCache(teamsCachePrefix(req.headers['companyid']), true);
        // Team membership decides which private projects a member's list holds.
        await removeCache(`UserProjectData:${req.headers['companyid']}:`, true);
        return res.status(200).json(team);

    } catch (error) {
        if (error instanceof TeamWriteError) return refuseWrite(res, error);
        res.status(500).json({ message: "An error occurred while updating the teams", error: error.message });
    }
}
