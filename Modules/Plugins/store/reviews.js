const crypto = require('crypto');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { myCache } = require('../../../Config/config');
const logger = require('../../../Config/loggerConfig');
const lifecycle = require('../helpers/lifecycle');
const catalog = require('../registry/catalog');
const client = require('./client');
const { REPORTED_SOURCES } = require('./usage');
const { forEachCompany } = require('./companies');

const MAX_TEXT = 2000;
const PAGE_SIZE = 20;
const MAX_PAGE = 500;
const COMPANY_LIMIT = 200;
const STORE_PAGE_TTL_SECONDS = 60;

const failure = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });
const run = (companyId, data, method) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PLUGIN_REVIEWS, data }, method);
const pageKey = (pluginId, page) => `pluginStoreReviews:${pluginId}:${page}`;

/* The store tells two reviewers apart without being able to say who either is: only this server holds the key. */
const reviewerOf = (token, companyId, userId) => crypto.createHmac('sha256', token).update(`${companyId}:${userId}`).digest('hex');

const goesToStore = (entry) => Boolean(entry) && REPORTED_SOURCES.includes(entry.source) && client.isEnabled();

const emptyDistribution = () => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

function summaryOf(reviews) {
    const distribution = emptyDistribution();
    reviews.forEach((review) => { distribution[review.rating] += 1; });
    const total = reviews.reduce((sum, review) => sum + review.rating, 0);
    return { average: reviews.length ? Math.round((total / reviews.length) * 10) / 10 : 0, count: reviews.length, distribution };
}

const isRating = (value) => Number.isInteger(value) && value >= 1 && value <= 5;
const textOf = (value) => (typeof value === 'string' ? value : '');
const replyOf = (reply) => (reply && textOf(reply.text) ? { text: reply.text, at: reply.at || null } : null);

function cleanStorePage(data) {
    const distribution = emptyDistribution();
    Object.keys(distribution).forEach((star) => { distribution[star] = Number(data?.distribution?.[star]) || 0; });
    return {
        average: Number(data?.average) || 0,
        count: Number(data?.count) || 0,
        distribution,
        total: Number(data?.total) || 0,
        reviews: (Array.isArray(data?.reviews) ? data.reviews : []).filter((review) => review && isRating(review.rating)).map((review) => ({
            id: String(review.id || ''),
            rating: review.rating,
            text: textOf(review.text),
            version: textOf(review.version),
            createdAt: review.createdAt || null,
            updatedAt: review.updatedAt || null,
            reply: replyOf(review.reply),
        })),
    };
}

async function storePage(pluginId, page) {
    const cached = myCache.get(pageKey(pluginId, page));
    if (cached) return cached;
    const { data } = await client.get(`/apps/${encodeURIComponent(pluginId)}/reviews?page=${page}&limit=${PAGE_SIZE}`);
    const clean = cleanStorePage(data);
    myCache.set(pageKey(pluginId, page), clean, STORE_PAGE_TTL_SECONDS);
    return clean;
}

const isInstalled = (plugin) => Boolean(plugin) && plugin.status !== 'uninstalled';

async function listReviews({ companyId, uid, pluginId, page = 1 }) {
    const at = Math.min(Math.max(Number.parseInt(page, 10) || 1, 1), MAX_PAGE);
    const [plugin, entry, rows] = await Promise.all([
        lifecycle.getPlugin(companyId, pluginId),
        catalog.getPluginById(pluginId),
        run(companyId, [{ pluginId, removed: { $ne: true } }, null, { sort: { updatedAt: -1 }, limit: COMPANY_LIMIT }], 'find'),
    ]);
    if (!entry && !isInstalled(plugin)) throw failure('Plugin not found.', 404, 'not_found');
    const own = rows || [];

    let store = null;
    let storeFailed = false;
    if (goesToStore(entry)) {
        try {
            store = await storePage(pluginId, at);
        } catch (error) {
            // An app the store does not know has no reviews there; anything else is a store that could not answer.
            storeFailed = error.statusCode !== 404;
            if (storeFailed) logger.warn(`[marketplace] reviews of ${pluginId} not read: ${error.message}`);
        }
    }

    const sent = new Map((store?.reviews || []).map((review) => [review.id, review]));
    const ownIds = new Set(own.map((review) => review.storeId).filter(Boolean));
    const { average, count, distribution } = store?.count ? store : summaryOf(own);
    return {
        average,
        count,
        distribution,
        canReview: isInstalled(plugin) && plugin.status !== 'blocked',
        shared: goesToStore(entry),
        company: own.map((review) => ({
            id: String(review._id),
            userId: review.userId,
            mine: String(review.userId) === String(uid),
            rating: review.rating,
            text: review.text,
            version: review.version,
            createdAt: review.createdAt,
            updatedAt: review.updatedAt,
            reply: sent.get(review.storeId)?.reply || null,
        })),
        others: [...sent.values()].filter((review) => !ownIds.has(review.id)),
        page: at,
        hasMore: Boolean(store) && at * PAGE_SIZE < store.total,
        storeFailed,
    };
}

/* Marked by the updatedAt that was sent, so an edit made meanwhile stays marked as not sent. */
const markSent = (companyId, review, storeId) => run(companyId, [
    { _id: review._id, updatedAt: review.updatedAt },
    { $set: { synced: true, storeId: String(storeId || '') } },
    { timestamps: false },
], 'updateOne');

async function sendReview(companyId, review) {
    const { pluginId, userId } = review;
    const entry = await catalog.getPluginById(pluginId);
    if (!goesToStore(entry)) {
        if (review.removed && !review.storeId) await run(companyId, [{ _id: review._id, removed: true }], 'deleteOne');
        return false;
    }
    if (review.removed) {
        await client.authorised('delete', (token) => `/reviews/${encodeURIComponent(pluginId)}/${reviewerOf(token, companyId, userId)}`);
        await run(companyId, [{ _id: review._id, removed: true }], 'deleteOne');
    } else {
        const answer = await client.authorised('put', '/reviews', (token) => ({
            pluginId,
            reviewer: reviewerOf(token, companyId, userId),
            rating: review.rating,
            text: review.text,
            version: review.version,
        }));
        await markSent(companyId, review, answer?.id);
    }
    myCache.del(pageKey(pluginId, 1));
    return true;
}

const trySend = (companyId, review) => sendReview(companyId, review)
    .catch((error) => logger.warn(`[marketplace] a review of ${review.pluginId} is kept to send later: ${error.message}`));

async function saveReview({ companyId, uid, pluginId, rating, text }) {
    if (!isRating(rating)) throw failure('rating must be a whole number from 1 to 5.', 400, 'invalid_request');
    if (text !== undefined && text !== null && typeof text !== 'string') throw failure('text must be text.', 400, 'invalid_request');
    const words = (text || '').trim();
    if (words.length > MAX_TEXT) throw failure(`text may be at most ${MAX_TEXT} characters.`, 400, 'invalid_request');
    const plugin = await lifecycle.getPlugin(companyId, pluginId);
    if (!isInstalled(plugin)) throw failure('Only a company that has this app can rate it.', 403, 'not_installed');
    if (plugin.status === 'blocked') throw failure('This app was stopped by the marketplace.', 403, 'blocked');

    const filter = { pluginId, userId: String(uid) };
    const change = { $set: { rating, text: words, version: plugin.version || '', synced: false, removed: false } };
    const save = () => run(companyId, [filter, change, { upsert: true, returnDocument: 'after' }], 'findOneAndUpdate');
    let review;
    try {
        review = await save();
    } catch (error) {
        if (!error || error.code !== 11000) throw error;
        review = await save();
    }
    trySend(companyId, review);
    return { id: String(review._id), rating, text: words, version: review.version, updatedAt: review.updatedAt };
}

async function removeReview({ companyId, uid, pluginId }) {
    const review = await run(companyId, [
        { pluginId, userId: String(uid), removed: { $ne: true } },
        { $set: { removed: true, synced: false } },
        { returnDocument: 'after' },
    ], 'findOneAndUpdate');
    if (review) trySend(companyId, review);
    return { removed: Boolean(review) };
}

const retryUnsent = () => forEachCompany('sending reviews', async (companyId) => {
    const waiting = await run(companyId, [{ synced: { $ne: true } }], 'find');
    for (const review of waiting || []) {
        // eslint-disable-next-line no-await-in-loop
        await trySend(companyId, review);
    }
});

module.exports = { listReviews, saveReview, removeReview, retryUnsent, reviewerOf, summaryOf, MAX_TEXT };
