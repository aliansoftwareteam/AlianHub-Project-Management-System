const mongoose = require('mongoose');

jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { buildContext, listMigrations } = require('../migrations');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { dbCollections } = require('../Config/collections');
const createSchema = require('../utils/mongo-handler/createSchema');
const { schema } = require('../utils/mongo-handler/schema');
const { checkType, tableType } = require('../utils/mongo-handler/mongoQueries');

const ID = '095-agent-computers';
const migration = require(`../migrations/${ID}`);

const INSTALL_INDEX = { name: 'ownerId_1_installId_1', key: { ownerId: 1, installId: 1 }, unique: true };
const logger = { info: jest.fn(), error: jest.fn() };

const tenants = (builds = [INSTALL_INDEX]) => {
    const indexes = {};
    return {
        crud: async (companyId, q, method) => {
            if (method === 'createIndexes') { indexes[companyId] = builds; return undefined; }
            if (method === 'listIndexes') return indexes[companyId] || [];
            return null;
        },
    };
};
const contextFor = (db, companies) => buildContext({ MongoDbCrudOpration: db.crud, SCHEMA_TYPE, logger, listCompanies: async () => companies.map((_id) => ({ _id })) });

describe('the agent computers collection', () => {
    test('is registered everywhere collections are registered', () => {
        expect(SCHEMA_TYPE.AGENT_COMPUTERS).toBe('agent_computers');
        expect(dbCollections.AGENT_COMPUTERS).toBe('agent_computers');
        expect(createSchema.agentComputersSchema).toBeInstanceOf(mongoose.Schema);
        expect(checkType(SCHEMA_TYPE.AGENT_COMPUTERS)).toBe(createSchema.agentComputersSchema);
        expect(tableType(SCHEMA_TYPE.AGENT_COMPUTERS)).toBe('agent_computers');
    });

    test('declares every field a PC writes, so the strict schema drops none', () => {
        expect(Object.keys(schema.agentComputers)).toEqual(expect.arrayContaining(['ownerId', 'name', 'installId', 'appVersion', 'sessionId', 'lastSeenAt', 'removedAt', 'removedBy']));
    });

    test('keeps one record per owner and install', () => {
        expect(createSchema.agentComputersSchema.indexes()).toContainEqual([{ ownerId: 1, installId: 1 }, expect.objectContaining({ unique: true })]);
    });
});

describe(`migration ${ID}`, () => {
    test('is listed after 094', () => {
        const ids = listMigrations().map((m) => m.id);
        expect(ids.indexOf(ID)).toBeGreaterThan(ids.indexOf('094-archive-completed-sprints'));
    });

    test('builds the index in every workspace', async () => {
        await migration.up(contextFor(tenants(), ['c1', 'c2']));
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('095 c1'));
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('095 c2'));
    });

    test('fails loudly when the index is missing after createIndexes', async () => {
        await expect(migration.indexCompany(contextFor(tenants([]), ['c1']), 'c1')).rejects.toThrow(/unique owner and install index/);
    });
});
