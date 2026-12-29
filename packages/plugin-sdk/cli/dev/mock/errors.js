export const refusal = (code, message) => Object.assign(new Error(message), { code });

export const invalid = (message) => refusal('invalid_request', message);
