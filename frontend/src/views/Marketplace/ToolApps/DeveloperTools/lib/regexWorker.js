import { runRegex } from './shared';

self.onmessage = (event) => {
    try {
        self.postMessage({ result: runRegex(event.data) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
