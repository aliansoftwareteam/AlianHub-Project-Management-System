const reviews = require('../store/reviews');
const logger = require('../../../Config/loggerConfig');

const handle = (call, statusText) => async (req, res) => {
    const { pluginId } = req.params;
    try {
        const data = await call({ companyId: req.headers['companyid'], uid: req.uid, pluginId }, req);
        return res.json({ status: true, statusText, data });
    } catch (error) {
        if (!error.statusCode) logger.error(`[plugin-reviews] ${pluginId} ${req.method} failed: ${error.message}`);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            status: false,
            statusText: statusCode === 500 ? 'The reviews could not be read or saved.' : error.message,
            code: error.code || 'failed',
        });
    }
};

exports.list = handle((ctx, req) => reviews.listReviews({ ...ctx, page: req.query.page }), 'Reviews fetched.');
exports.save = handle((ctx, req) => reviews.saveReview({ ...ctx, rating: req.body?.rating, text: req.body?.text }), 'Review saved.');
exports.remove = handle((ctx) => reviews.removeReview(ctx), 'Review removed.');
