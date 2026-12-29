jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Mcp/toolApps/text', () => ({
    PLUGIN: 'alianhub-text-tools',
    NAME: 'Text Tools',
    CONFIG_KEY: 'MCP_TOOLS_TEXT',
    TOOLS: [{ name: 'text.echo', action: 'text.echo', run: async (_ctx, args) => ({ echoed: args.text }) }],
    SCOPES: { 'text.echo': 'docs:read' },
}));

const fs = require('fs');
const path = require('path');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
const { SEED_PLUGINS } = require('../Modules/Plugins/registry/seed');
const TOOL_APP_SEEDS = require('../Modules/Plugins/registry/toolApps');
const toolApps = require('../Modules/Mcp/toolApps');
const { scopeForTool } = require('../Modules/Mcp/scopes');
const bundled = fs.readdirSync(path.join(__dirname, '../Modules/Plugins/bundled'));

const C = '6f0000000000000000000c01';
const IDS = ['alianhub-image-tools', 'alianhub-developer-tools', 'alianhub-text-tools', 'alianhub-data-tools'];

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('tool apps in the catalog', () => {
    it('lists the four apps as valid first-party app manifests', () => {
        expect(TOOL_APP_SEEDS.map((seed) => seed.pluginId)).toEqual(IDS);
        TOOL_APP_SEEDS.forEach((seed) => {
            expect(SEED_PLUGINS).toContain(seed);
            expect(seed).toMatchObject({ pluginType: 'app', author: 'Alian Software', appUrl: '' });
            const { valid, errors } = validateManifest({ ...seed, id: seed.pluginId, version: seed.latestVersion });
            expect(errors).toEqual([]);
            expect(valid).toBe(true);
        });
    });

    it('ships none of them bundled, so a workspace gets them only by installing', () => {
        IDS.forEach((id) => expect(bundled).not.toContain(`${id}.json`));
    });

    it('gives each app an agent setting named after its own flag', () => {
        TOOL_APP_SEEDS.forEach((seed) => {
            const key = Object.keys(toolApps.APPS).find((k) => toolApps.APPS[k].PLUGIN === seed.pluginId);
            expect(seed.settingsPanel.fields).toEqual([expect.objectContaining({ key: toolApps.FLAGS[key], type: 'boolean', default: true })]);
            expect(toolApps.APPS[key].CONFIG_KEY).toBe(toolApps.FLAGS[key]);
        });
    });

    it('has a page in the app for every listed app', () => {
        const map = fs.readFileSync(path.join(__dirname, '../frontend/src/views/Marketplace/firstPartyApps.js'), 'utf8');
        IDS.forEach((id) => expect(map).toContain(`'${id}'`));
    });
});

describe('tool app agent tools', () => {
    const echo = toolApps.TOOLS.find((tool) => tool.name === 'text.echo');
    const ctx = { companyId: C };

    it('refuses while the app is not installed or not active', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        await expect(echo.run(ctx, { text: 'hi' })).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/not installed/) });
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-text-tools', status: 'inactive', config: {} });
        await expect(echo.run(ctx, { text: 'hi' })).rejects.toMatchObject({ code: -32004 });
    });

    it('refuses when an admin turned agent access off', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-text-tools', status: 'active', config: { MCP_TOOLS_TEXT: false } });
        await expect(echo.run(ctx, { text: 'hi' })).rejects.toThrow(/turned off for agents/);
    });

    it('runs while the app is installed, active and agent access is on', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-text-tools', status: 'active', config: {} });
        await expect(echo.run(ctx, { text: 'hi' })).resolves.toEqual({ echoed: 'hi' });
    });

    it('offers an app\'s tools only while its server flag is on', () => {
        const before = process.env.MCP_TOOLS_TEXT;
        try {
            delete process.env.MCP_TOOLS_TEXT;
            expect(toolApps.offered().map((tool) => tool.name)).toContain('text.echo');
            process.env.MCP_TOOLS_TEXT = 'off';
            expect(toolApps.offered().map((tool) => tool.name)).not.toContain('text.echo');
        } finally {
            if (before === undefined) delete process.env.MCP_TOOLS_TEXT; else process.env.MCP_TOOLS_TEXT = before;
        }
    });

    it('names a scope for every tool', () => {
        expect(scopeForTool('text.echo')).toBe('docs:read');
        Object.values(toolApps.APPS).forEach((app) => app.TOOLS.forEach((tool) => expect(app.SCOPES[tool.name]).toBeTruthy()));
    });
});

describe('tool app agent actions', () => {
    const registry = require('../Modules/Agents/registry');

    it('registers an action for every agent tool of the real apps', () => {
        ['image', 'developer', 'text', 'data'].forEach((key) => {
            jest.requireActual(`../Modules/Mcp/toolApps/${key}`).TOOLS.forEach((tool) => expect(registry.has(tool.action)).toBe(true));
        });
    });
});
