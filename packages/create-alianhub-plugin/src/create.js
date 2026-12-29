import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InputError } from './errors.js';
import { TEMPLATES } from './templates.js';

const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

async function assertEmpty(folder) {
    const names = await readdir(folder).catch((error) => {
        if (error.code === 'ENOENT') return [];
        throw new InputError(`${folder} cannot be used: ${error.code}`);
    });
    if (names.length) throw new InputError(`${folder} is not empty. Choose a new folder; nothing was changed.`);
}

/** The developer kit: the one beside this package in the AlianHub repository, else the published one of the same version. */
async function sdkFor(folder) {
    const beside = pathOf('../../plugin-sdk');
    const { name } = await readJson(join(beside, 'package.json')).catch(() => ({}));
    if (name === '@alianhub/plugin-sdk') return `file:${relative(folder, beside).replace(/\\/g, '/')}`;
    return `^${(await readJson(pathOf('../package.json'))).version}`;
}

export async function createApp({ folder, id, name, template, url }) {
    await assertEmpty(folder);
    const { manifest, dev, shared, scripts } = TEMPLATES[template];
    const app = { id, name, url: url || `https://${id}.example.com/` };
    const writeJson = (file, value) => writeFile(join(folder, file), `${JSON.stringify(value, null, 2)}\n`);
    const sdk = await sdkFor(resolve(folder));

    await mkdir(folder, { recursive: true });
    await cp(pathOf(`../templates/${template}`), folder, { recursive: true });
    await Promise.all(Object.entries(shared).map(([file, source]) => cp(pathOf(`../templates/shared/${source}`), join(folder, file))));

    const guide = await readFile(pathOf(`../templates/${template}/README.md`), 'utf8');
    await writeFile(join(folder, 'README.md'), `# ${name}\n\n${guide}`);
    await writeFile(join(folder, '.gitignore'), 'node_modules/\n.env\n');
    // npm links a folder by default, and a linked kit is left without its own dependencies.
    if (sdk.startsWith('file:')) await writeFile(join(folder, '.npmrc'), 'install-links=true\n');
    await writeJson('manifest.json', manifest(app));
    await writeJson('alianhub.dev.json', dev(app));
    await writeJson('package.json', {
        name: id,
        private: true,
        type: 'module',
        scripts: { dev: 'alianhub-plugin dev', validate: 'alianhub-plugin validate', submit: 'alianhub-plugin submit', ...scripts },
        devDependencies: { '@alianhub/plugin-sdk': sdk },
    });
}
