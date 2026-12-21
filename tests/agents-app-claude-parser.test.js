/* AlianHub Agents: Claude Code's stream lines become app events, and nothing it prints can crash the app. */
const fs = require('fs');
const path = require('path');
const { createParser, KIND, OUTCOME, classify, resetFromText, fileName } = require('../agents-app/main/claude/parser');

const FIXTURES = path.join(__dirname, '..', 'agents-app', 'test-fixtures');

const readAll = (name) => {
    const skipped = [];
    const parser = createParser({ log: (message) => skipped.push(message) });
    const events = fs.readFileSync(path.join(FIXTURES, name), 'utf8').split('\n').flatMap((line) => parser.push(line));
    return { events, skipped, parser, steps: events.filter((e) => e.type === 'step'), end: events.find((e) => e.type === 'end') };
};

describe('the stream parser', () => {
    it('reads a lead-only job to its answer', () => {
        const { events, steps, end, skipped } = readAll('claude-2.1.353-lead-done.jsonl');
        expect(events[0]).toEqual(expect.objectContaining({ type: 'session', sessionId: expect.any(String), version: '2.1.353' }));
        expect(steps.map((s) => s.kind)).toEqual([KIND.WORKING, KIND.READING, KIND.WRITING, KIND.TALKING]);
        expect(steps.every((s) => s.agent === 'lead')).toBe(true);
        expect(fileName(steps[1].file)).toBe('notes.txt');
        expect(fileName(steps[2].file)).toBe('coupons.txt');
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.DONE, text: expect.stringContaining('SPRING10'), usage: { input: 1200, output: 340 } }));
        expect(skipped).toEqual([]);
    });

    it('names the helper each step belongs to and says once when it is done', () => {
        const { steps, end } = readAll('claude-2.1.353-helpers.jsonl');
        expect(steps[0]).toEqual(expect.objectContaining({ agent: 'lead', kind: KIND.HELPER_STARTS, helper: 'scout', text: 'Read the notes' }));
        expect(steps.filter((s) => s.agent === 'scout').map((s) => s.kind)).toEqual([KIND.SEARCHING, KIND.READING, KIND.TALKING, KIND.HELPER_DONE]);
        expect(end.outcome).toBe(OUTCOME.DONE);
    });

    it('turns a used-up plan into a rest with the time it is back', () => {
        const { steps, end } = readAll('claude-2.1.353-usage-limit.jsonl');
        expect(steps.find((s) => s.kind === KIND.ASLEEP)).toEqual(expect.objectContaining({ resetsAt: 1797890400000 }));
        expect(steps.some((s) => s.kind === KIND.TALKING)).toBe(false);
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.LIMIT, resetsAt: 1797890400000 }));
    });

    it('reads the older usage limit line with its time', () => {
        const { end } = readAll('claude-older-usage-limit.jsonl');
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.LIMIT, resetsAt: 1797890400000 }));
    });

    it('notices that Claude is signed out', () => {
        expect(readAll('claude-2.1.353-signed-out.jsonl').end.outcome).toBe(OUTCOME.SIGNED_OUT);
    });

    it('notices a plan without Claude Code', () => {
        expect(readAll('claude-free-plan.jsonl').end.outcome).toBe(OUTCOME.PLAN);
    });

    it('fails a job that ran out of turns', () => {
        expect(readAll('claude-max-turns.jsonl').end).toEqual(expect.objectContaining({ outcome: OUTCOME.FAILED, text: 'error_max_turns' }));
    });

    it('skips and logs what it does not know, from a newer version, and still finishes', () => {
        const { steps, end, skipped } = readAll('claude-newer-shapes.jsonl');
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.DONE, text: 'Found it.' }));
        expect(steps.map((s) => s.kind)).toEqual([KIND.SEARCHING, KIND.TALKING]);
        expect(skipped.join('\n')).toMatch(/agent_heartbeat/);
        expect(skipped.join('\n')).toMatch(/brand_new_subtype/);
        expect(skipped.join('\n')).toMatch(/not JSON/);
        expect(skipped.join('\n')).toMatch(/without a type/);
    });

    it('stays quiet about the background-task notes a team job prints', () => {
        const skipped = [];
        const parser = createParser({ log: (message) => skipped.push(message) });
        expect(parser.push(JSON.stringify({ type: 'system', subtype: 'background_tasks_changed', session_id: 's' }))).toEqual([]);
        expect(skipped).toEqual([]);
    });

    it('never throws, whatever the line', () => {
        const parser = createParser();
        const odd = ['', '   ', 'null', '[]', '42', '"text"', '{"type":"assistant"}', '{"type":"assistant","message":{"content":"text"}}',
            '{"type":"user","message":{"content":[null,1,"x"]}}', '{"type":"system"}', '{"type":"result"}', '{"type":"rate_limit_event"}', '{'];
        odd.forEach((line) => expect(() => parser.push(line)).not.toThrow());
    });

    it('ends a job that stopped without an answer as failed, or by what it said on stderr', () => {
        expect(createParser().finish({ code: 1 })).toEqual(expect.objectContaining({ outcome: OUTCOME.FAILED, noResult: true }));
        expect(createParser().finish({ code: 1, stderr: 'OAuth token has expired. Please run /login' }).outcome).toBe(OUTCOME.SIGNED_OUT);
        const parser = createParser();
        parser.push(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }));
        expect(parser.finish({ code: 0 }).outcome).toBe(OUTCOME.DONE);
    });

    it('tells the kinds of error apart', () => {
        expect(classify('Claude AI usage limit reached|1797890400')).toBe(OUTCOME.LIMIT);
        expect(classify('Credit balance is too low')).toBe(OUTCOME.PLAN);
        expect(classify('Invalid API key · Please run /login')).toBe(OUTCOME.SIGNED_OUT);
        expect(classify('Something broke')).toBe(OUTCOME.FAILED);
        expect(resetFromText('limit reached|1797890400')).toBe(1797890400000);
        expect(resetFromText('no time here')).toBeNull();
    });
});
