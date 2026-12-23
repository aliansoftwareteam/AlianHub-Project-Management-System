const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const cache = require('../../Config/cache');

exports.planFeature = async (req, res) => {
    try {
        const planFeatureCacheKey = 'planfeature'; 
        let planFeature = await cache.get(planFeatureCacheKey);
        let isFromCache = true;
        if (!planFeature) {
            isFromCache = false;
            const planFeatureObj = {
                type: SCHEMA_TYPE.PLANFEATURE,
                data: []
            };

            planFeature = await MongoDbCrudOpration('global', planFeatureObj, 'find');

            if (!planFeature || planFeature.length === 0) {
                return res.status(404).json({ message: 'No plan feature found' });
            }

            if (isFromCache) {
                res.set({
                    'FromCache': 'true',
                    'cacheExpireTime': await cache.expiresAt(planFeatureCacheKey)
                });
            }
            await cache.set(planFeatureCacheKey, planFeature, cache.LONG_TTL_SECONDS);
        }

        res.status(200).json(planFeature);
    } catch (error) {
        res.status(404).json({ message: 'An error occurred while fetching the planFeature', error: error.message });
    }
};

exports.planFeatureDisplay = async (req, res) => {
    try {
        const planFeatureDisplayCacheKey = 'planfeaturedisplay'; 
        let planFeatureDisplay = await cache.get(planFeatureDisplayCacheKey);
        let isFromCache = true;
        if (!planFeatureDisplay) {
            isFromCache = false;
            const planFeatureDisplayObj = {
                type: SCHEMA_TYPE.PLANFEATUREDISPLAY,
                data: []
            };

            planFeatureDisplay = await MongoDbCrudOpration('global', planFeatureDisplayObj, 'find');

            if (!planFeatureDisplay || planFeatureDisplay.length === 0) {
                return res.status(404).json({ message: 'No plan feature display found' });
            }

            await cache.set(planFeatureDisplayCacheKey, planFeatureDisplay, cache.LONG_TTL_SECONDS);
        }
        if (isFromCache) {
            res.set({
                'FromCache': 'true',
                'cacheExpireTime': await cache.expiresAt(planFeatureDisplayCacheKey)
            });
        }
        res.status(200).json(planFeatureDisplay);
    } catch (error) {
        res.status(404).json({ message: 'An error occurred while fetching the planFeatureDisplay', error: error.message });
    }
};