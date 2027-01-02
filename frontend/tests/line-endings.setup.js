import fs from 'fs';
import { syncBuiltinESMExports } from 'module';

/* Git on Windows checks files out with CRLF, and the specs that read the source match the "\n" it is committed with. */
if (process.platform === 'win32' && !fs.readFileSync.asCommitted) {
    const readFileSync = fs.readFileSync;
    fs.readFileSync = (...args) => {
        const content = readFileSync(...args);
        return typeof content === 'string' ? content.replace(/\r\n/g, '\n') : content;
    };
    fs.readFileSync.asCommitted = true;
    syncBuiltinESMExports();
}
