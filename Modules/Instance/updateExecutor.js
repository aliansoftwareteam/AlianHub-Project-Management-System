const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const semver = require('semver');
const logger = require('../../Config/loggerConfig');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const buildInfo = require('../../Config/buildInfo');
const socketEmitter = require('../../event/socketEventEmitter');

const ROOT = path.resolve(__dirname, '..', '..');
const GIT_TIMEOUT = 60000;
const NPM_TIMEOUT = 300000;
const MIN_DISK_MB = 500;

const run = (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.UPDATE_HISTORY, data }, method);

function exec(cmd, args, opts = {}) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { cwd: ROOT, timeout: opts.timeout || GIT_TIMEOUT, ...opts }, (err, stdout, stderr) => {
            if (err) return reject(Object.assign(err, { stdout, stderr }));
            resolve({ stdout: stdout.toString().trim(), stderr: stderr.toString().trim() });
        });
    });
}

function emitProgress(updateId, step) {
    socketEmitter.emit('update', { module: 'instanceUpdate', event: 'UPDATE_PROGRESS', updateId, step });
}

async function preflight(targetVersion) {
    const checks = [];

    if (!fs.existsSync(path.join(ROOT, '.git'))) {
        checks.push({ name: 'git', ok: false, error: 'Not a git repository. One-click update requires a git-based install.' });
        return { ok: false, checks };
    }
    checks.push({ name: 'git', ok: true });

    try {
        const { stdout } = await exec('git', ['status', '--porcelain']);
        if (stdout.length > 0) {
            checks.push({ name: 'clean_tree', ok: false, error: 'Uncommitted changes detected. Commit or stash them before updating.' });
        } else {
            checks.push({ name: 'clean_tree', ok: true });
        }
    } catch (err) {
        checks.push({ name: 'clean_tree', ok: false, error: err.message });
    }

    try {
        const free = diskFree();
        if (free !== null && free < MIN_DISK_MB) {
            checks.push({ name: 'disk_space', ok: false, error: `Only ${free} MB free. At least ${MIN_DISK_MB} MB required.` });
        } else {
            checks.push({ name: 'disk_space', ok: true, detail: free !== null ? `${free} MB free` : 'Could not determine' });
        }
    } catch {
        checks.push({ name: 'disk_space', ok: true, detail: 'Could not determine' });
    }

    const build = buildInfo.summary();
    const current = build.release || build.version;
    if (targetVersion && semver.valid(targetVersion) && semver.valid(current)) {
        if (!semver.gt(targetVersion, current)) {
            checks.push({ name: 'version', ok: false, error: `Target ${targetVersion} is not newer than current ${current}.` });
        } else {
            checks.push({ name: 'version', ok: true });
        }
    } else {
        checks.push({ name: 'version', ok: true, detail: 'Could not compare versions.' });
    }

    const nodeVersion = process.versions.node;
    checks.push({ name: 'node_version', ok: true, detail: `v${nodeVersion}` });

    return { ok: checks.every((c) => c.ok), checks };
}

function diskFree() {
    if (os.platform() === 'win32') return null;
    try {
        const stat = fs.statfsSync(ROOT);
        return Math.floor((stat.bfree * stat.bsize) / (1024 * 1024));
    } catch {
        return null;
    }
}

async function executeUpdate(targetVersion, triggeredBy) {
    const build = buildInfo.summary();
    const fromVersion = build.release || build.version;
    const tag = `v${targetVersion}`;

    const record = {
        fromVersion,
        toVersion: targetVersion,
        startedAt: new Date(),
        completedAt: null,
        status: 'running',
        failedStep: null,
        error: null,
        steps: [],
        triggeredBy: triggeredBy || 'unknown',
        method: 'git',
    };

    const saved = await run([record], 'insertOne');
    const updateId = String(saved._id || saved.insertedId);

    const addStep = (name, status, error) => {
        const step = { name, status, startedAt: new Date(), completedAt: null, error: error || null };
        record.steps.push(step);
        emitProgress(updateId, { ...step, updateId });
        return step;
    };

    const completeStep = (step, status, error) => {
        step.status = status;
        step.completedAt = new Date();
        step.error = error || null;
        emitProgress(updateId, { ...step, updateId });
    };

    const fail = async (step, error) => {
        completeStep(step, 'failed', error);
        record.status = 'failed';
        record.failedStep = step.name;
        record.error = error;
        record.completedAt = new Date();
        await run([{ _id: saved._id || saved.insertedId }, { $set: record }], 'findOneAndUpdate').catch(() => {});
        emitProgress(updateId, { name: 'done', status: 'failed', error, updateId });
        return { ok: false, updateId, error, failedStep: step.name, record };
    };

    try {
        // 1. git fetch
        let step = addStep('fetch', 'running');
        try {
            await exec('git', ['fetch', 'origin', '--tags'], { timeout: GIT_TIMEOUT });
            completeStep(step, 'completed');
        } catch (err) {
            return fail(step, `git fetch failed: ${err.message}`);
        }

        // 2. git checkout tag
        step = addStep('checkout', 'running');
        try {
            await exec('git', ['checkout', tag], { timeout: GIT_TIMEOUT });
            completeStep(step, 'completed');
        } catch (err) {
            return fail(step, `git checkout ${tag} failed: ${err.message}`);
        }

        // 3. npm install --production
        step = addStep('install', 'running');
        try {
            const npmCmd = os.platform() === 'win32' ? 'npm.cmd' : 'npm';
            await exec(npmCmd, ['install', '--production'], { timeout: NPM_TIMEOUT });
            completeStep(step, 'completed');
        } catch (err) {
            return fail(step, `npm install failed: ${err.message}`);
        }

        // 4. Run migrations
        step = addStep('migrations', 'running');
        try {
            const migrations = require('../../migrations');
            const result = await migrations.runMigrations(migrations.liveDeps());
            if (result.failed) {
                return fail(step, `Migration ${result.failed.id} failed: ${result.failed.error}`);
            }
            completeStep(step, 'completed');
        } catch (err) {
            return fail(step, `Migrations failed: ${err.message}`);
        }

        // 5. Mark complete
        record.status = 'completed';
        record.completedAt = new Date();
        await run([{ _id: saved._id || saved.insertedId }, { $set: record }], 'findOneAndUpdate').catch(() => {});
        emitProgress(updateId, { name: 'done', status: 'completed', updateId });

        logger.info(`[update] Updated from ${fromVersion} to ${targetVersion}`);

        return { ok: true, updateId, record };
    } catch (err) {
        record.status = 'failed';
        record.error = err.message;
        record.completedAt = new Date();
        await run([{ _id: saved._id || saved.insertedId }, { $set: record }], 'findOneAndUpdate').catch(() => {});
        return { ok: false, updateId, error: err.message, record };
    }
}

async function getUpdateHistory(limit = 20) {
    try {
        return await run([{}, { sort: { startedAt: -1 }, limit }], 'find');
    } catch {
        return [];
    }
}

module.exports = { preflight, executeUpdate, getUpdateHistory };
