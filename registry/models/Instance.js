const mongoose = require('mongoose');

const instanceSchema = new mongoose.Schema({
    instanceId: { type: String, required: true, unique: true, index: true },
    version: { type: String, default: '' },
    nodeVersion: { type: String, default: '' },
    os: { type: String, default: '' },
    platform: { type: String, default: '' },
    firstSeen: { type: Date, default: Date.now },
    lastSeen: { type: Date, default: Date.now, index: true },
}, { timestamps: false });

module.exports = mongoose.model('Instance', instanceSchema);
