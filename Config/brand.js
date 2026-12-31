const fs = require('fs');
const path = require('path');

const BRAND_FILE = path.join(__dirname, '..', 'brandSettings.json');
const DEFAULT_NAME = 'Alian Hub';

/* What .env.example, the settings catalogue and brandSettings.json ship with, so holding one of these is not a choice. */
const SHIPPED_NAMES = ['AlianHub', DEFAULT_NAME];

const readBrandFile = () => {
    try {
        return JSON.parse(fs.readFileSync(BRAND_FILE, 'utf8')) || {};
    } catch {
        return {};
    }
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/* The name given to this install, in the console or the environment (APP_NAME) or else in brandSettings.json; '' when none was. */
const chosenName = (env = process.env) => [env.APP_NAME, readBrandFile().productName].map(text).find((name) => name && !SHIPPED_NAMES.includes(name)) || '';

const productName = () => chosenName() || text(readBrandFile().productName) || DEFAULT_NAME;

module.exports = { BRAND_FILE, chosenName, productName };
