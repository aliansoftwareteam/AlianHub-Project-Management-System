const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const telemetry = require('./routes/telemetry');

const PORT = process.env.REGISTRY_PORT || 3500;
const MONGO_URL = process.env.REGISTRY_MONGO_URL || 'mongodb://localhost:27017/alianhub-registry';

const app = express();

app.use(express.json({ limit: '16kb' }));
app.use(rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false }));

app.use('/v1/telemetry', telemetry);

app.get('/health', (req, res) => res.json({ ok: true }));

mongoose.connect(MONGO_URL).then(() => {
    app.listen(PORT, () => console.log(`Registry listening on ${PORT}`));
}).catch((err) => {
    console.error(`Registry could not connect to MongoDB: ${err.message}`);
    process.exit(1);
});
