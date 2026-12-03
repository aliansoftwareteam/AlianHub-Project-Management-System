const { Router } = require('express');
const Instance = require('../models/Instance');

const router = Router();

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_STR = 128;

function sanitize(value) {
    return typeof value === 'string' ? value.slice(0, MAX_STR).trim() : '';
}

router.post('/ping', async (req, res) => {
    const { instanceId, version, nodeVersion, os, platform } = req.body || {};
    if (!instanceId || !UUID_RX.test(instanceId)) {
        return res.status(400).json({ error: 'A valid UUIDv4 instanceId is required.' });
    }

    try {
        await Instance.findOneAndUpdate(
            { instanceId },
            {
                $set: { version: sanitize(version), nodeVersion: sanitize(nodeVersion), os: sanitize(os), platform: sanitize(platform), lastSeen: new Date() },
                $setOnInsert: { firstSeen: new Date() },
            },
            { upsert: true },
        );
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: 'Internal error.' });
    }
});

router.get('/stats', async (req, res) => {
    try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const [total, active30d, versionDist] = await Promise.all([
            Instance.countDocuments(),
            Instance.countDocuments({ lastSeen: { $gte: thirtyDaysAgo } }),
            Instance.aggregate([
                { $group: { _id: '$version', count: { $sum: 1 } } },
                { $sort: { count: -1 } },
                { $limit: 50 },
            ]),
        ]);

        res.json({
            total,
            activeLast30Days: active30d,
            versions: versionDist.map((v) => ({ version: v._id || 'unknown', count: v.count })),
        });
    } catch (err) {
        res.status(500).json({ error: 'Internal error.' });
    }
});

module.exports = router;
