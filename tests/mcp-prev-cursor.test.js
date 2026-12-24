/* Task 129: a previous cursor on the AI-app list tools. cursor.page runs here over a plain array, so
   the offsets it reads are the rows it returns. */
const cursor = require('../Modules/Mcp/cursor');

const ROWS = Array.from({ length: 100 }, (_, n) => n);
const ctx = { companyId: 'c1', userId: 'u1', token: { _id: 't1' } };
const readRows = ({ skip, limit }) => ROWS.slice(skip, skip + limit);
const pageOf = (args, over = ctx, tool = 'members.list') => cursor.page(over, tool, args, readRows);
const claimsOf = (signed) => JSON.parse(Buffer.from(signed.split('.')[0], 'base64url').toString('utf8'));
const invalid = { code: -32602 };

const secondPage = async (limit) => pageOf({ limit, cursor: (await pageOf({ limit })).nextCursor });

afterEach(() => jest.restoreAllMocks());

describe('a previous cursor', () => {
    it('is left out on a first page', async () => {
        const first = await pageOf({});
        expect(first.rows).toEqual(ROWS.slice(0, 25));
        expect(first.prevCursor).toBeUndefined();
        expect(cursor.links(first)).toEqual({ nextCursor: first.nextCursor });
    });

    it('goes back from offset 50 with page size 25 to rows 25 to 49, and on to the start', async () => {
        const third = await pageOf({ cursor: (await secondPage()).nextCursor });
        expect(third.rows).toEqual(ROWS.slice(50, 75));
        const back = await pageOf({ cursor: third.prevCursor });
        expect(back.rows).toEqual(ROWS.slice(25, 50));
        expect((await pageOf({ cursor: back.nextCursor })).rows).toEqual(third.rows);
        const start = await pageOf({ cursor: back.prevCursor });
        expect(start.rows).toEqual(ROWS.slice(0, 25));
        expect(start.prevCursor).toBeUndefined();
        expect(start.nextCursor).toEqual(expect.any(String));
    });

    it('never overlaps the page it came from when the page size grew', async () => {
        const second = await secondPage(10);
        expect(second.rows).toEqual(ROWS.slice(10, 20));
        const back = await pageOf({ limit: 25, cursor: second.prevCursor });
        expect(back.rows).toEqual(ROWS.slice(0, 10));
        expect(back.prevCursor).toBeUndefined();
    });

    it('answers with the first page when the list shrank and nothing is left before it', async () => {
        const third = await pageOf({ cursor: (await secondPage()).nextCursor });
        const shrunk = ({ skip, limit }) => ROWS.slice(0, 20).slice(skip, skip + limit);
        const back = await cursor.page(ctx, 'members.list', { cursor: third.prevCursor }, shrunk);
        expect(back.rows).toEqual(ROWS.slice(0, 20));
        expect(cursor.links(back)).toEqual({});
    });

    it('carries its direction in the signed part, under a query hash of its own', async () => {
        const { prevCursor, nextCursor } = await secondPage();
        expect(claimsOf(prevCursor)).toMatchObject({ o: 25, d: 'b' });
        expect(claimsOf(nextCursor)).not.toHaveProperty('d');
        expect(claimsOf(prevCursor).q).not.toBe(claimsOf(nextCursor).q);
    });

    it('is good only for the company, caller, token, tool and query it was issued for', async () => {
        const { prevCursor } = await secondPage();
        expect((await pageOf({ cursor: prevCursor, limit: 5 })).rows).toEqual(ROWS.slice(20, 25));
        for (const [over, tool, args] of [
            [{ ...ctx, companyId: 'c2' }, 'members.list', {}],
            [{ ...ctx, userId: 'u2' }, 'members.list', {}],
            [{ ...ctx, token: { _id: 't2' } }, 'members.list', {}],
            [ctx, 'goals.list', {}],
            [ctx, 'members.list', { query: 'ann' }],
        ]) {
            await expect(pageOf({ ...args, cursor: prevCursor }, over, tool)).rejects.toMatchObject(invalid);
        }
    });

    it('is refused once edited, stripped of its direction or expired', async () => {
        const { prevCursor } = await secondPage();
        const mac = prevCursor.split('.')[1];
        const edited = (change) => `${Buffer.from(JSON.stringify({ ...claimsOf(prevCursor), ...change })).toString('base64url')}.${mac}`;
        await expect(pageOf({ cursor: edited({ o: 75 }) })).rejects.toMatchObject(invalid);
        await expect(pageOf({ cursor: edited({ d: undefined }) })).rejects.toMatchObject(invalid);
        jest.spyOn(Date, 'now').mockReturnValue(Date.now() + cursor.TTL_MS + 1000);
        await expect(pageOf({ cursor: prevCursor })).rejects.toMatchObject(invalid);
    });

    it('refuses a direction it does not know, and a previous cursor at the very start', async () => {
        await expect(pageOf({ cursor: cursor.issue(ctx, 'members.list', {}, 0, { before: true }) })).rejects.toMatchObject(invalid);
        expect((await pageOf({ cursor: cursor.issue(ctx, 'members.list', {}, 5, { before: true }) })).rows).toEqual(ROWS.slice(0, 5));
    });

    it('stays within the 2,000 characters the strict tools accept', async () => {
        expect((await secondPage()).prevCursor.length).toBeLessThanOrEqual(2000);
    });
});
