const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
const mockCache = new Map();
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn((...args) => mockDb.crud(...args)) }));
jest.mock('../Config/config', () => ({ myCache: { get: (k) => mockCache.get(k), set: (k, v) => mockCache.set(k, v), del: (k) => mockCache.delete(k) } }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/lifecycle', () => ({ getPlugin: jest.fn() }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({ getPluginById: jest.fn() }));
jest.mock('../Modules/Plugins/store/client', () => ({ isEnabled: jest.fn(() => true), reportsUsage: () => true, get: jest.fn(), authorised: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const catalog = require('../Modules/Plugins/registry/catalog');
const client = require('../Modules/Plugins/store/client');
const reviews = require('../Modules/Plugins/store/reviews');
const controller = require('../Modules/Plugins/controller/reviews');

const C = '6f0000000000000000000c01';
const ME = '6f0000000000000000000a01';
const settle = () => new Promise((resolve) => { setImmediate(() => setImmediate(resolve)); });
const mine = { companyId: C, uid: ME, pluginId: 'board' };
const rows = () => mockDb.crud(C, { type: SCHEMA_TYPE.PLUGIN_REVIEWS, data: [{}] }, 'find');
const storeSays = (data) => client.get.mockResolvedValue({ data: { average: 0, count: 0, distribution: {}, reviews: [], total: 0, ...data } });

beforeEach(() => {
    jest.clearAllMocks();
    mockCache.clear();
    mockDb = fakeMongo.create();
    client.isEnabled.mockReturnValue(true);
    client.authorised.mockImplementation(async (method) => (method === 'put' ? { id: 'store-1' } : { removed: true }));
    lifecycle.getPlugin.mockResolvedValue({ pluginId: 'board', status: 'active', version: '1.2.0' });
    catalog.getPluginById.mockResolvedValue({ pluginId: 'board', source: 'store' });
    storeSays({});
});

describe('rating an app', () => {
    it('keeps one review per person and tells the store the stars and text, never who wrote it', async () => {
        await reviews.saveReview({ ...mine, rating: 3, text: 'fine' });
        await reviews.saveReview({ ...mine, rating: 5, text: '  Great now  ' });
        await settle();
        expect(await rows()).toEqual([expect.objectContaining({ userId: ME, rating: 5, text: 'Great now', version: '1.2.0', synced: true, storeId: 'store-1' })]);
        const body = client.authorised.mock.calls.at(-1)[2]('ahs_token');
        expect(body).toEqual({ pluginId: 'board', reviewer: reviews.reviewerOf('ahs_token', C, ME), rating: 5, text: 'Great now', version: '1.2.0' });
        expect(body.reviewer).toMatch(/^[0-9a-f]{64}$/);
        expect(JSON.stringify(body)).not.toContain(ME);
        expect(JSON.stringify(body)).not.toContain(C);
    });

    it('is saved when the store does not answer, and sent later', async () => {
        client.authorised.mockRejectedValueOnce(new Error('timeout'));
        await reviews.saveReview({ ...mine, rating: 4 });
        await settle();
        expect((await rows())[0]).toMatchObject({ rating: 4, synced: false });
        mockDb.seed(SCHEMA_TYPE.COMPANIES, { _id: C });
        await reviews.retryUnsent();
        expect((await rows())[0]).toMatchObject({ synced: true, storeId: 'store-1' });
    });

    it('of an app only this server has stays here', async () => {
        catalog.getPluginById.mockResolvedValue({ pluginId: 'board', source: 'owner' });
        await reviews.saveReview({ ...mine, rating: 4 });
        await settle();
        expect(client.authorised).not.toHaveBeenCalled();
        expect((await reviews.listReviews(mine)).company).toHaveLength(1);
        expect(client.get).not.toHaveBeenCalled();
    });

    it.each([[0], [6], [4.5], ['5'], [null]])('refuses %p stars', async (rating) => {
        await expect(reviews.saveReview({ ...mine, rating })).rejects.toMatchObject({ statusCode: 400 });
    });

    it('refuses a text that is too long, a company without the app, and a blocked app', async () => {
        await expect(reviews.saveReview({ ...mine, rating: 5, text: 'x'.repeat(reviews.MAX_TEXT + 1) })).rejects.toMatchObject({ statusCode: 400 });
        lifecycle.getPlugin.mockResolvedValue(null);
        await expect(reviews.saveReview({ ...mine, rating: 5 })).rejects.toMatchObject({ code: 'not_installed' });
        lifecycle.getPlugin.mockResolvedValue({ pluginId: 'board', status: 'blocked' });
        await expect(reviews.saveReview({ ...mine, rating: 5 })).rejects.toMatchObject({ code: 'blocked' });
    });
});

describe('removing a review', () => {
    it('removes it here and in the store', async () => {
        await reviews.saveReview({ ...mine, rating: 2 });
        await settle();
        expect(await reviews.removeReview(mine)).toEqual({ removed: true });
        await settle();
        expect(await rows()).toEqual([]);
        const [method, path] = client.authorised.mock.calls.at(-1);
        expect([method, path('t')]).toEqual(['delete', `/reviews/board/${reviews.reviewerOf('t', C, ME)}`]);
        expect(await reviews.removeReview(mine)).toEqual({ removed: false });
    });

    it('hides it at once and removes it from the store later when the store does not answer', async () => {
        await reviews.saveReview({ ...mine, rating: 2 });
        await settle();
        client.authorised.mockRejectedValueOnce(new Error('timeout'));
        await reviews.removeReview(mine);
        await settle();
        expect((await reviews.listReviews(mine)).company).toEqual([]);
        mockDb.seed(SCHEMA_TYPE.COMPANIES, { _id: C });
        await reviews.retryUnsent();
        expect(await rows()).toEqual([]);
    });
});

describe('reading reviews', () => {
    it('shows this company\'s own by person and the rest without one, and no review twice', async () => {
        await reviews.saveReview({ ...mine, rating: 5, text: 'Ours' });
        await settle();
        storeSays({
            average: 4.5, count: 2, distribution: { 4: 1, 5: 1 }, total: 2,
            reviews: [
                { id: 'store-1', rating: 5, text: 'Ours', reply: { text: 'Thank you', at: '2026-12-28' } },
                { id: 'store-2', rating: 4, text: 'Elsewhere', reply: null, reviewer: 'secret-hash' },
            ],
        });
        const answer = await reviews.listReviews(mine);
        expect(answer).toMatchObject({ average: 4.5, count: 2, distribution: { 1: 0, 4: 1, 5: 1 }, canReview: true, hasMore: false, storeFailed: false });
        expect(answer.company).toEqual([expect.objectContaining({ userId: ME, mine: true, text: 'Ours', reply: { text: 'Thank you', at: '2026-12-28' } })]);
        expect(answer.others).toEqual([expect.objectContaining({ id: 'store-2', text: 'Elsewhere' })]);
        expect(JSON.stringify(answer.others)).not.toContain('secret-hash');
    });

    it('still shows this company\'s reviews when the store does not answer', async () => {
        await reviews.saveReview({ ...mine, rating: 4 });
        await settle();
        client.get.mockRejectedValue(new Error('timeout'));
        expect(await reviews.listReviews(mine)).toMatchObject({ average: 4, count: 1, storeFailed: true, others: [] });
    });

    it('answers 404 for an app nobody knows', async () => {
        lifecycle.getPlugin.mockResolvedValue(null);
        catalog.getPluginById.mockResolvedValue(null);
        const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
        await controller.list({ headers: { companyid: C }, uid: ME, params: { pluginId: 'nope' }, query: {} }, res);
        expect(res).toMatchObject({ code: 404, body: { status: false, code: 'not_found' } });
    });
});
