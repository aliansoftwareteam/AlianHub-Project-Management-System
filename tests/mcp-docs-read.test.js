const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Modules/Agents/actions', () => ({ authorizeRead: jest.fn(async () => true), perform: jest.fn(), RefusedError: class RefusedError extends Error {} }));
jest.mock('../Modules/Automations/engine/tools', () => ({ oid: (id) => (/^[0-9a-fA-F]{24}$/.test(String(id)) ? String(id) : null) }));
jest.mock('../Modules/Mcp/brief', () => ({ buildBrief: jest.fn() }));
jest.mock('../Config/permissionGuard', () => ({ ...jest.requireActual('../Config/permissionGuard'), getRoleType: jest.fn(async () => require('../Config/roleTypes').ROLE_OWNER) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const actions = require('../Modules/Agents/actions');
const tools = require('../Modules/Mcp/tools');

const C = '6f0000000000000000000c01';
const ctx = { companyId: C, userId: 'u1', actor: { kind: 'agent', userId: 'u1' }, ip: '1.1.1.1', projectIds: [] };
const read = (pageId) => tools.call(ctx, 'docs.read', { pageId });

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
});

describe('F3 — docs.read returns the stored page body', () => {
    it('reads a page that has only html as Markdown', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, {
            title: 'Release checklist',
            content: { html: '<h1>Release</h1><p>Tag&nbsp;the build.</p><ul><li>Run smoke tests</li></ul>' },
            rawText: 'Release Tag the build. Run smoke tests',
            updatedAt: new Date('2026-09-01T00:00:00Z'),
        });
        const out = await read(page._id);
        expect(out).toEqual({ pageId: page._id, title: 'Release checklist', updatedAt: new Date('2026-09-01T00:00:00Z'), text: '# Release\n\nTag the build.\n\n- Run smoke tests' });
        expect(actions.authorizeRead).toHaveBeenCalledWith(expect.objectContaining({ companyId: C, action: 'docs.read', actor: ctx.actor }));
    });

    it('uses rawText when the page has no html', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Imported', rawText: 'Plain imported body', content: {} });
        expect((await read(page._id)).text).toBe('Plain imported body');
    });

    it('reads html written over several lines without leaving its tags in the text', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, {
            title: 'Runbook',
            content: { html: '<h2>Deploy</h2>\n<p>Run <b>one</b>\r\nthen <b>two</b></p>\n<pre><code>npm ci\nnpm test</code></pre>', blocks: { blocks: [] } },
        });
        expect((await read(page._id)).text).toBe('## Deploy\n\nRun **one** then **two**\n\n```\nnpm ci npm test\n```');
        const noBlocks = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Old', content: { html: '<p>one\n<i>two</i></p>' } });
        expect((await read(noBlocks._id)).text).toBe('one *two*');
    });

    it('reads the blocks the editor saved, not the html drawn from them', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, {
            title: 'Costs',
            content: {
                html: '<h2>Costs</h2><table><tr><td>Item</td><td>Price</td></tr></table>',
                blocks: { blocks: [
                    { type: 'header', data: { text: 'Costs', level: 2 } },
                    { type: 'table', data: { withHeadings: true, content: [['Item', 'Price'], ['<b>Pump</b>', '12']] } },
                ] },
            },
        });
        expect((await read(page._id)).text).toBe('## Costs\n\n| Item | Price |\n| --- | --- |\n| **Pump** | 12 |');
    });

    it('renders blocks when neither html nor rawText is stored', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, {
            title: 'Blocks only',
            content: { blocks: [{ type: 'paragraph', data: { text: 'From blocks' } }] },
        });
        expect((await read(page._id)).text).toContain('From blocks');
    });

    it('prefers the html over the 5000-char rawText excerpt, and says so when it stops at 40000', async () => {
        const long = 'x'.repeat(50000);
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Long', content: { html: `<p>${long}</p>` }, rawText: long.slice(0, 5000) });
        const out = await read(page._id);
        expect(out.text).toHaveLength(40000);
        expect(out.text).toBe(long.slice(0, 40000));
        expect(out.cut).toBe(true);
        const whole = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Just fits', content: { html: `<p>${long.slice(0, 40000)}</p>` } });
        expect(await read(whole._id)).not.toHaveProperty('cut');
        const emoji = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Ends in an emoji', content: { html: `<p>${'x'.repeat(39999)}😀 more</p>` } });
        expect((await read(emoji._id)).text).toBe('x'.repeat(39999));
    });

    it('reads html with text outside any tag without showing the tags in it', async () => {
        const page = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Pasted', content: { html: '<h1>T</h1>plain <b>bold</b> &amp; 5 &lt; 6<p>end</p>' } });
        expect((await read(page._id)).text).toBe('# T\n\nplain **bold** & 5 < 6\nend');
    });

    it('reports a missing or deleted page and an invalid id', async () => {
        const gone = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Trashed', deletedStatusKey: 1, content: { html: '<p>x</p>' } });
        expect(await read(gone._id)).toEqual({ error: 'That doc was not found. Ask the person which doc they mean.' });
        expect(await read('6f00000000000000000000ff')).toEqual({ error: 'That doc was not found. Ask the person which doc they mean.' });
        expect(await read('not-an-id')).toEqual({ error: 'That is not a doc id. Use an id from pages.search.' });
    });
});

describe('defect 5 — docs.read honours the token\'s project scope and page visibility', () => {
    const P1 = '6f0000000000000000000a01';
    const P2 = '6f0000000000000000000a02';
    const scoped = (pageId) => tools.call({ ...ctx, projectIds: [P1] }, 'docs.read', { pageId });

    it('refuses a page outside the projects the token is scoped to', async () => {
        mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: 'u1', roleType: 1, status: 2, isDelete: false });
        [P1, P2].forEach((_id) => mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id, ProjectName: 'Project', isPrivateSpace: false, deletedStatusKey: 0 }));
        const inside =mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'In scope', ProjectID: P1, content: { html: '<p>ok</p>' } });
        const outside = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Out of scope', ProjectID: P2, content: { html: '<p>secret</p>' } });
        const companyWide = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Company wide', content: { html: '<p>handbook</p>' } });

        expect((await scoped(inside._id)).text).toBe('ok');
        expect(await scoped(outside._id)).toEqual({ error: 'That doc was not found. Ask the person which doc they mean.' });
        expect(await scoped(companyWide._id)).toEqual({ error: 'That doc was not found. Ask the person which doc they mean.' });
        expect((await read(companyWide._id)).text).toBe('handbook');
    });

    it('refuses another member\'s private page and reads the holder\'s own', async () => {
        const theirs = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Theirs', visibility: 'private', createdBy: 'u2', content: { html: '<p>private</p>' } });
        const mine = mockDb.seed(SCHEMA_TYPE.PAGES, { title: 'Mine', visibility: 'private', createdBy: 'u1', content: { html: '<p>own notes</p>' } });

        expect(await read(theirs._id)).toEqual({ error: 'That doc was not found. Ask the person which doc they mean.' });
        expect((await read(mine._id)).text).toBe('own notes');
    });
});
