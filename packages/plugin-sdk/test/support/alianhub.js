import { createRequire } from 'node:module';

export const ROOT = new URL('../../../../', import.meta.url);

const require = createRequire(new URL('package.json', ROOT));
const EMPTY = { find: [], findOne: null, countDocuments: 0, updateOne: {}, deleteOne: {} };
const quiet = () => {};

function replace(file, exports) {
    const filename = require.resolve(file);
    require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

replace('./utils/mongo-handler/mongoQueries.js', { MongoDbCrudOpration: async (companyId, query, method) => EMPTY[method] });
replace('./Config/loggerConfig.js', { info: quiet, warn: quiet, error: quiet, debug: quiet });

/** A file of AlianHub's own server, over an empty database, to hold the kit against the real thing. */
export const alianHub = (file) => require(`./${file}`);
