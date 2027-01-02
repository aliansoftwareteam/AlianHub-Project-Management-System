const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const cache = require('../../Config/cache');

exports.getTours = async (req, res) => {
    try {
        const toursCacheKey = 'tours'; 
        let tours = await cache.get(toursCacheKey);
        let isFromCache = true;
        if (!tours) {
            isFromCache = false;
            const toursObj = {
                type: SCHEMA_TYPE.TOURS,
                data: []
            };

            tours = await MongoDbCrudOpration('global', toursObj, 'find');

            if (!tours || tours.length === 0) {
                return res.status(404).json({ message: 'No tours found' });
            }

            await cache.set(toursCacheKey, tours, cache.LONG_TTL_SECONDS);
        }

        if (isFromCache) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(toursCacheKey)
            });
        }

        res.status(200).json(tours);
    } catch (error) {
        res.status(404).json({ message: 'An error occurred while fetching the tours', error: error.message });
    }
};