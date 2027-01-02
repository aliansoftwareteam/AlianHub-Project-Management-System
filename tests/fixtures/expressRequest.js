const http = require('http');
const express = require('express');

const app = express();

/* A request as Express hands it to a handler: `headers` and `ip` are read from its prototype, so a copy of its own
 * properties has neither. */
module.exports = ({ headers = {}, ip = '127.0.0.1', ...own } = {}) => {
    const req = Object.setPrototypeOf(new http.IncomingMessage({ remoteAddress: ip }), app.request);
    req.headers = headers;
    return Object.assign(req, own);
};
