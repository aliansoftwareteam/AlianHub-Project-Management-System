const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { channelOf, feedUrlFor, createInstallGate, signingFromStatus, UPDATE_CHECK_INTERVAL_MS } = require('../agents-app/main/helpers/updates');
const { createHeartbeat, HEARTBEAT_INTERVAL_MS } = require('../agents-app/main/helpers/heartbeat');

describe('the update channel', () => {
    it('follows stable for a release and beta for a pre-release', () => {
        expect(channelOf('0.1.0')).toBe('stable');
        expect(channelOf('0.2.0-beta.3')).toBe('beta');
        expect(feedUrlFor('0.1.0')).toBe('https://downloads.alianhub.com/agents/stable/');
        expect(feedUrlFor('0.2.0-beta.3')).toBe('https://downloads.alianhub.com/agents/beta/');
    });

    it('finds the file the build writes, which keeps its name for a beta too', () => {
        const build = yaml.load(fs.readFileSync(path.join(__dirname, '..', 'agents-app', 'electron-builder.yml'), 'utf8'));
        expect(build.detectUpdateChannel).toBe(false);
        expect(build.publish).toEqual({ provider: 'generic', url: feedUrlFor('0.1.0') });
    });

    it('checks every four hours', () => {
        expect(UPDATE_CHECK_INTERVAL_MS).toBe(4 * 60 * 60 * 1000);
    });
});

describe('installing an update', () => {
    it('installs at once when no job is running', () => {
        const install = jest.fn();
        const gate = createInstallGate({ install });
        expect(gate.updateReady()).toBe(true);
        expect(install).toHaveBeenCalledTimes(1);
    });

    it('waits while a job is busy and installs once it ends', () => {
        const install = jest.fn();
        const gate = createInstallGate({ install });
        gate.setJobBusy(true);
        expect(gate.updateReady()).toBe(false);
        expect(install).not.toHaveBeenCalled();
        gate.setJobBusy(true);
        expect(install).not.toHaveBeenCalled();
        expect(gate.setJobBusy(false)).toBe(true);
        expect(install).toHaveBeenCalledTimes(1);
    });

    it('installs only once', () => {
        const install = jest.fn();
        const gate = createInstallGate({ install });
        gate.updateReady();
        gate.updateReady();
        gate.setJobBusy(false);
        expect(install).toHaveBeenCalledTimes(1);
    });

    it('does nothing when the job ends with no update waiting', () => {
        const install = jest.fn();
        const gate = createInstallGate({ install });
        gate.setJobBusy(true);
        gate.setJobBusy(false);
        expect(install).not.toHaveBeenCalled();
    });
});

describe('the signing report', () => {
    it('reports an unsigned build instead of hiding it', () => {
        expect(signingFromStatus('Valid\r\n')).toBe('signed');
        expect(signingFromStatus('NotSigned\r\n')).toBe('unsigned');
        expect(signingFromStatus('HashMismatch')).toBe('unsigned');
        expect(signingFromStatus('')).toBe('unsigned');
        expect(signingFromStatus('Valid', { packaged: false })).toBe('development');
    });
});

describe('the sign of life', () => {
    const fakeTimers = () => {
        const timers = { fn: null, setInterval: jest.fn((fn) => { timers.fn = fn; return 1; }), clearInterval: jest.fn() };
        return timers;
    };

    it('beats at once and then every 30 seconds', async () => {
        const timers = fakeTimers();
        const beat = jest.fn().mockResolvedValue();
        const heartbeat = createHeartbeat({ beat, timers });
        heartbeat.start();
        expect(HEARTBEAT_INTERVAL_MS).toBe(30000);
        expect(timers.setInterval).toHaveBeenCalledWith(expect.any(Function), 30000);
        expect(beat).toHaveBeenCalledTimes(1);
        await Promise.resolve();
        await Promise.resolve();
        await timers.fn();
        expect(beat).toHaveBeenCalledTimes(2);
    });

    it('never stacks a beat on one still waiting for the server', async () => {
        const timers = fakeTimers();
        let release;
        const beat = jest.fn(() => new Promise((resolve) => { release = resolve; }));
        const heartbeat = createHeartbeat({ beat, timers });
        heartbeat.start();
        await timers.fn();
        expect(beat).toHaveBeenCalledTimes(1);
        release();
    });

    it('keeps beating after a failed beat, and stops on request', async () => {
        const timers = fakeTimers();
        const beat = jest.fn().mockRejectedValue(new Error('offline'));
        const heartbeat = createHeartbeat({ beat, timers });
        heartbeat.start();
        await new Promise((resolve) => setImmediate(resolve));
        await timers.fn();
        expect(beat).toHaveBeenCalledTimes(2);
        heartbeat.start();
        expect(timers.setInterval).toHaveBeenCalledTimes(1);
        heartbeat.stop();
        expect(timers.clearInterval).toHaveBeenCalledWith(1);
    });
});
