import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { parseArgs } from 'node:util';
import { readAnswers, templateList } from './answers.js';
import { createApp } from './create.js';
import { InputError } from './errors.js';

const HELP = `Make an app for the AlianHub marketplace.

  create-alianhub-plugin <folder> [options]

  --template <name>   What to start from, by its name or its number
${templateList.replace(/^/gm, '                    ')}
  --name <text>       The name people see; made from the folder name when left out
  --url <address>     Where the app will run on the internet, when you know it already

The name of the folder is the id of the app. In a terminal, it asks for what you leave out.

Guide: https://docs.alianhub.com/developer/apps/quick-start`;

const text = { type: 'string' };
const flag = { type: 'boolean' };
const OPTIONS = { template: text, name: text, url: text, help: { ...flag, short: 'h' }, version: { ...flag, short: 'v' } };

function parse(args) {
    try {
        return parseArgs({ args, options: OPTIONS, allowPositionals: true });
    } catch (error) {
        throw new InputError(error.message.split('. To specify')[0]);
    }
}

function nextSteps({ folder, name }) {
    const place = relative(process.cwd(), folder);
    const steps = [...(place ? [`cd ${/\s/.test(place) ? `"${place}"` : place}`] : []), 'npm install', 'npm run dev'];
    return `${name} is ready in ${folder}\n\n${steps.map((step) => `  ${step}`).join('\n')}\n\nThen open the address it prints. README.md says what each file is for.`;
}

export async function main(args, { input = process.stdin, output = process.stdout, errors = process.stderr } = {}) {
    try {
        const { values, positionals } = parse(args);
        if (values.help) {
            output.write(`${HELP}\n`);
            return 0;
        }
        if (values.version) {
            output.write(`${JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version}\n`);
            return 0;
        }
        if (positionals.length > 1) throw new InputError('Name one folder. A name with spaces cannot be the id of an app.');
        const answers = await readAnswers({ folder: positionals[0], values, input, output });
        await createApp(answers);
        output.write(`${nextSteps(answers)}\n`);
        return 0;
    } catch (error) {
        if (!(error instanceof InputError)) throw error;
        errors.write(`${error.message}\n`);
        return 1;
    }
}
