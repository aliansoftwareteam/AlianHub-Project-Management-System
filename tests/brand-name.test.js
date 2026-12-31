jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
const mockPdf = jest.fn(() => ({ pipe: jest.fn(), end: jest.fn() }));
jest.mock('pdfmake', () => function PdfPrinter() { this.createPdfKitDocument = mockPdf; });
const mockPush = jest.fn(async () => ({}));
jest.mock('../Modules/notification/notification-middleware/sendNotification', () => ({ sendFCMNotification: mockPush }));

const fs = require('fs');
const os = require('os');
const path = require('path');
const { BRAND_FILE, chosenName, productName } = require('../Config/brand');
const { shellPage } = require('../Config/shellPage');
const { serveModule } = require('./fixtures/workspaceScoping');

const ROOT = path.join(__dirname, '..');
const savedName = process.env.APP_NAME;
const readFileSync = fs.readFileSync;

let brandFile;
const setNames = ({ saved, file }) => {
    if (saved === undefined) delete process.env.APP_NAME;
    else process.env.APP_NAME = saved;
    brandFile = file;
};

beforeEach(() => {
    jest.spyOn(fs, 'readFileSync').mockImplementation((target, ...rest) => {
        if (target !== BRAND_FILE) return readFileSync(target, ...rest);
        if (brandFile === undefined) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
        return brandFile;
    });
    setNames({ saved: 'AlianHub', file: '{"productName":"Alian Hub"}' });
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
    if (savedName === undefined) delete process.env.APP_NAME;
    else process.env.APP_NAME = savedName;
});

describe('the product name', () => {
    it.each([
        ['the saved name over the brand file', { saved: 'Acme Work', file: '{"productName":"Acme"}' }, 'Acme Work'],
        ['the saved name when the brand file is as shipped', { saved: ' Acme Work ', file: '{"productName":"Alian Hub"}' }, 'Acme Work'],
        ['the brand file when the saved name is as shipped', { saved: 'AlianHub', file: '{"productName":"Acme"}' }, 'Acme'],
        ['the brand file when no name is saved', { saved: undefined, file: '{"productName":"Acme"}' }, 'Acme'],
        ['the brand file when the saved name is blank', { saved: '  ', file: '{"productName":"Acme"}' }, 'Acme'],
        ['the saved name when there is no brand file', { saved: 'Acme Work', file: undefined }, 'Acme Work'],
    ])('is %s', (_, names, expected) => {
        setNames(names);
        expect(chosenName()).toBe(expected);
        expect(productName()).toBe(expected);
    });

    it.each([
        ['as shipped', { saved: 'AlianHub', file: '{"productName":"Alian Hub"}' }],
        ['when nothing is set', { saved: undefined, file: undefined }],
        ['when the brand file cannot be read as JSON', { saved: undefined, file: '{' }],
        ['when the brand file holds null', { saved: undefined, file: 'null' }],
        ['when the brand file names something that is not text', { saved: undefined, file: '{"productName":7}' }],
    ])('is Alian Hub, and nobody chose it, %s', (_, names) => {
        setNames(names);
        expect(chosenName()).toBe('');
        expect(productName()).toBe('Alian Hub');
    });
});

describe('a saved name reaches', () => {
    beforeEach(() => setNames({ saved: 'Acme & Co', file: '{"productName":"Alian Hub"}' }));

    it('the settings the web app reads, on the next request', async () => {
        const app = await serveModule((server) => require('../Modules/Admin/admin').init(server));
        try {
            expect((await app.call('GET', '/api/v1/getBrandSettingsData')).body.productName).toBe('Acme & Co');
            setNames({ saved: 'Renamed', file: '{"productName":"Alian Hub"}' });
            expect((await app.call('GET', '/api/v1/getBrandSettingsData')).body.productName).toBe('Renamed');
        } finally {
            await app.close();
        }
    });

    it.each([
        ['securityAlertMail', ['Ann', '10.0.0.1']],
        ['passwordExpiredMail', ['ann@example.test', 'https://hub.example.test/x']],
        ['forgotPassword', ['ann@example.test', 'https://hub.example.test/x']],
        ['sendEmailInvitation', ['https://hub.example.test/x', 'Northwind']],
        ['sendEmailVerification', ['https://hub.example.test/x', 'https://hub.example.test']],
        ['sendMagicLink', ['https://hub.example.test/x']],
    ])('the subject and the body of the %s email', (file, args) => {
        const { subject, mail } = require(`../Modules/Template/${file}`)(...args);
        expect(subject).toContain('Acme & Co');
        expect(mail).toContain('Acme &amp; Co');
        expect(subject + mail).not.toContain('Alian Hub');
        expect(mail).not.toMatch(/<title>(?!Acme &amp; Co<)/);
    });

    it.each([
        ['a task', () => require('../Modules/Template/emailTemplate/main-template').renderHTML({ templateHeader: { title: '', description: [] } })],
        ['any other', () => require('../Modules/Template/emailTemplate/commonTemplate').notificationCommonTemplate('Done')],
    ])('the title and the last line of %s notification email', (_, render) => {
        const mail = render();
        expect(mail).toContain('<title>Acme &amp; Co</title>');
        expect(mail).toContain(`© ${new Date().getFullYear()} Acme &amp; Co`);
        expect(mail).not.toMatch(/Alian ?-? ?hub/i);
    });

    it('the head of an exported PDF', () => {
        require('../Modules/Export/pdf').exportPdf({ headers: { companyid: 'c1' }, body: { type: 'timesheet' } }, { setHeader: jest.fn() });
        expect(mockPdf.mock.calls[0][0].content[0]).toMatchObject({ text: 'Acme & Co', style: 'brand' });
    });

    it.each([
        ['saved', { saved: 'Acme', file: undefined }],
        ['in the brand file, though the setting still holds the shipped one', { saved: 'AlianHub', file: '{"productName":"Acme"}' }],
    ])('the sender of SES mail, from the name %s', (_, names) => {
        setNames(names);
        expect(require('../Modules/mailProvider').fromHeader('ses', { ...process.env, AWS_SES_FROM_DEFAULT: 'hi@example.test' })).toEqual({ name: 'Acme', address: 'hi@example.test' });
    });

    it('the title of a push notice', async () => {
        const push = require('../Modules/notification/notification-middleware/push-controllerV2');
        jest.spyOn(push, 'performCleanup').mockResolvedValue();
        await push.sendNotificationBody({ type: 'task', message: 'Moved', companyId: 'c1' });
        expect(mockPush.mock.calls[0][0].notification.title).toBe('Acme & Co - Task Notification');
    });
});

/* A name kept in one file only: whoever reads brandSettings.json or APP_NAME for it skips the other. */
it('has one reader in the server', () => {
    const readers = [];
    const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((entry) => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (file.endsWith('.js') && /(?:brandSettings|data)\??\.productName|\benv\.APP_NAME|config\.APP_NAME|env\('APP_NAME'\)/.test(readFileSync(path.join(ROOT, file), 'utf8').replace(/^\s*\/\/.*$/gm, ''))) readers.push(file);
    });
    ['Config', 'Modules', 'common-storage', 'utils', 'event', 'middlewares'].forEach(walk);
    expect(readers).toEqual(['Config/brand.js', 'Config/config.js', 'Modules/mailProvider.js']);
});

describe('the page and the manifest the server sends', () => {
    let dir;
    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-brand-'));
        ['index.html', 'manifest.webmanifest'].forEach((file) => fs.copyFileSync(path.join(ROOT, 'frontend/public', file), path.join(dir, file)));
    });
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

    const ask = (route) => {
        const res = { type: jest.fn(() => res), send: jest.fn(() => res), status: jest.fn(() => res) };
        const next = jest.fn();
        shellPage(path.join(dir, 'index.html'))({ method: 'GET', path: route, protocol: 'https', get: () => 'hub.example.com' }, res, next);
        return { type: res.type.mock.calls[0]?.[0], body: res.send.mock.calls[0]?.[0], passedOn: next.mock.calls.length === 1 };
    };

    it('carry a chosen name everywhere the shipped one stood, escaped in the page', () => {
        setNames({ saved: 'Acme "<b>" & $& Co', file: undefined });
        const { body } = ask('/');
        expect(body).toContain('<title>Acme &quot;&lt;b&gt;&quot; &amp; $&amp; Co – Project management for your team</title>');
        expect(body).not.toContain('AlianHub');

        const manifest = ask('/manifest.webmanifest');
        expect(manifest.type).toBe('application/manifest+json');
        expect(JSON.parse(manifest.body)).toEqual({
            ...JSON.parse(readFileSync(path.join(ROOT, 'frontend/public/manifest.webmanifest'), 'utf8')),
            name: 'Acme "<b>" & $& Co',
            short_name: 'Acme "<b>" & $& Co',
        });
    });

    it('stay as built when no name was chosen', () => {
        expect(ask('/').body).toBe(readFileSync(path.join(ROOT, 'frontend/public/index.html'), 'utf8').replace(/__APP_ORIGIN__/g, 'https://hub.example.com'));
        expect(ask('/manifest.webmanifest')).toEqual({ type: undefined, body: undefined, passedOn: true });
    });
});
