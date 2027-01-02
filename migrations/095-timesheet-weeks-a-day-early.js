/* A server west of UTC stored each submitted week a day early, Sunday to Saturday, and looked it up the same way. Weeks
 * are read on their own days since this release, so without this an approved week would open as a draft and unlock.
 * Moved weeks run Monday to Sunday, so a second run changes nothing. A week already submitted again on its own days is
 * left with its newer record. */

const ID = '095-timesheet-weeks-a-day-early';

const SUNDAY = 0;
const SATURDAY = 6;

const startsItsDay = (date) => new Date(date).setHours(0, 0, 0, 0) === date.getTime();
const nextDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
const storedEarly = (start, end) => start.getTimezoneOffset() > 0
    && start.getDay() === SUNDAY && end.getDay() === SATURDAY && startsItsDay(start) && startsItsDay(end);

module.exports = {
    id: ID,
    scope: 'company',
    async up(ctx) {
        const type = ctx.SCHEMA_TYPE.TIMESHEET_APPROVAL;
        await ctx.forEachCompany(async (companyId) => {
            const counts = { moved: 0, left: 0 };
            const weeks = await ctx.company(companyId, { type, data: [{ periodType: 'week' }, { userId: 1, periodStart: 1, periodEnd: 1 }] }, 'find') || [];
            for (const week of weeks) {
                const [start, end] = [new Date(week.periodStart), new Date(week.periodEnd)];
                if (!storedEarly(start, end)) continue;
                const days = { periodStart: nextDay(start), periodEnd: nextDay(end) };
                const newer = await ctx.company(companyId, { type, data: [{ userId: week.userId, ...days, deletedStatusKey: 0 }] }, 'findOne');
                if (newer) counts.left += 1;
                else {
                    await ctx.company(companyId, { type, data: [{ _id: week._id }, { $set: days }] }, 'updateOne');
                    counts.moved += 1;
                }
            }
            ctx.logger.info(`[migrations] 095 ${companyId}: ${JSON.stringify(counts)}`);
            return counts;
        });
    },
};
