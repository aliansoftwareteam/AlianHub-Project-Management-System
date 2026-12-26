jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({ adjustInstallCount: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
const { checkValue, checkConfig, validateFields } = require('../Modules/Plugins/helpers/settingsFields');
const pdfTools = require('../Modules/Mcp/pdfTools');

const C = '6f0000000000000000000c01';
const FIELDS = [
    { key: 'title', type: 'text', label: 'Title', required: true, pattern: '[A-Z][a-z]+' },
    { key: 'limit', type: 'number', label: 'Limit', min: 1, max: 10, default: 5 },
    { key: 'compact', type: 'boolean', label: 'Compact', default: false },
    { key: 'view', type: 'select', label: 'View', options: ['board', { value: 'list', label: 'List' }] },
    { key: 'tags', type: 'multiselect', label: 'Tags', options: ['a', 'b', 'c'] },
    { key: 'accent', type: 'color', label: 'Accent', default: '#3366ff' },
];

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('settings fields in a manifest', () => {
    it('accepts every supported type', () => {
        expect(validateFields(FIELDS)).toEqual([]);
        expect(validateManifest({ id: 'p', name: 'P', version: '1.0.0', settingsPanel: { label: 'P', fields: FIELDS } }).valid).toBe(true);
    });

    it('names each broken field', () => {
        const errors = validateFields([
            { key: '1bad', type: 'text', label: 'x' },
            { key: 'kind', type: 'date', label: 'x' },
            { key: 'pick', type: 'select', label: 'x' },
            { key: 'n', type: 'number', label: 'x', min: 5, max: 1 },
            { key: 'p', type: 'text', label: 'x', pattern: '(' },
            { key: 'd', type: 'number', label: 'x', max: 3, default: 9 },
            { key: 'nolabel', type: 'text' },
            { key: 'n', type: 'boolean', label: 'again' },
        ]);
        expect(errors.join('\n')).toMatch(/fields\[0\]\.key/);
        expect(errors.join('\n')).toMatch(/fields\[1\]\.type/);
        expect(errors.join('\n')).toMatch(/fields\[2\]\.options/);
        expect(errors.join('\n')).toMatch(/fields\[3\]\.min must not exceed max/);
        expect(errors.join('\n')).toMatch(/fields\[4\]\.pattern/);
        expect(errors.join('\n')).toMatch(/fields\[5\]\.default/);
        expect(errors.join('\n')).toMatch(/fields\[6\]\.label/);
        expect(errors.join('\n')).toMatch(/keys must be unique: n/);
        expect(validateFields('nope')).toHaveLength(1);
    });
});

describe('a saved value', () => {
    const field = (key) => FIELDS.find((f) => f.key === key);

    it('fits its field type', () => {
        expect(checkValue(field('title'), '')).toBe('required');
        expect(checkValue(field('title'), 'Hello')).toBe('');
        expect(checkValue(field('title'), 'hello')).toBe('pattern');
        expect(checkValue(field('title'), 'hello', { patterns: false })).toBe('');
        expect(checkValue(field('limit'), 0)).toBe('min');
        expect(checkValue(field('limit'), 11)).toBe('max');
        expect(checkValue(field('limit'), '5')).toBe('type');
        expect(checkValue(field('compact'), 'true')).toBe('type');
        expect(checkValue(field('compact'), false)).toBe('');
        expect(checkValue(field('view'), 'list')).toBe('');
        expect(checkValue(field('view'), 'grid')).toBe('option');
        expect(checkValue(field('tags'), ['a', 'c'])).toBe('');
        expect(checkValue(field('tags'), ['a', 'a'])).toBe('option');
        expect(checkValue(field('tags'), ['z'])).toBe('option');
        expect(checkValue(field('accent'), '#ABCDEF')).toBe('');
        expect(checkValue(field('accent'), 'red')).toBe('color');
    });

    it('is checked as a whole config, keeping keys the fields do not name', () => {
        expect(checkConfig(FIELDS, { title: 'Ok', limit: 3, legacy: 'kept' })).toEqual({});
        expect(checkConfig(FIELDS, { limit: 30, view: 'grid' })).toEqual({ title: 'required', limit: 'max', view: 'option' });
    });
});

describe('updatePluginConfig', () => {
    const plugin = { pluginId: 'p', status: 'active', settingsPanel: { label: 'P', fields: FIELDS }, config: {} };

    it('refuses a config that breaks a field, naming the fields, and writes nothing', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(plugin);
        await expect(lifecycle.updatePluginConfig(C, 'p', { title: 'Ok', limit: 99 })).rejects.toMatchObject({ statusCode: 400, code: 'invalid_config', data: { errors: { limit: 'max' } } });
        expect(MongoDbCrudOpration).toHaveBeenCalledTimes(1);
    });

    it('leaves the pattern to the form, so a publisher pattern never runs on the server', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(plugin);
        await expect(lifecycle.updatePluginConfig(C, 'p', { title: 'lowercase' })).resolves.toMatchObject({ config: { title: 'lowercase' } });
    });

    it('refuses a config that is not an object', async () => {
        await expect(lifecycle.updatePluginConfig(C, 'p', ['x'])).rejects.toMatchObject({ statusCode: 400 });
        await expect(lifecycle.updatePluginConfig(C, 'p', 'x')).rejects.toMatchObject({ statusCode: 400 });
    });

    it('still takes any keys for a plugin without fields', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ ...plugin, settingsPanel: { label: 'P' } });
        await expect(lifecycle.updatePluginConfig(C, 'p', { anything: '1' })).resolves.toMatchObject({ config: { anything: '1' } });
    });
});

describe('PDF Tools agent access', () => {
    const info = pdfTools.TOOLS.find((tool) => tool.name === 'pdf.info');
    const ctx = { companyId: C };

    it('refuses when an admin turned agent access off or turned the plugin off', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-pdf-tools', status: 'active', config: { MCP_TOOLS_PDF: false } });
        await expect(info.run(ctx, { content: 'x' })).rejects.toThrow(/turned off for agents/);
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-pdf-tools', status: 'inactive', config: {} });
        await expect(info.run(ctx, { content: 'x' })).rejects.toThrow(/turned off for agents/);
    });

    it('lets the call through when access is on or the workspace was never seeded', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-pdf-tools', status: 'active', config: { MCP_TOOLS_PDF: true } });
        await expect(info.run(ctx, {})).rejects.toThrow(/No PDF content provided/);
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        await expect(info.run(ctx, {})).rejects.toThrow(/No PDF content provided/);
    });
});
