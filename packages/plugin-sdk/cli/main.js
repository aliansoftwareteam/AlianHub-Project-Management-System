import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CliError, UsageError } from './errors.js';
import { KEY_VARIABLE } from './store.js';

const HELP = `Build and publish an app for the AlianHub marketplace.

  alianhub-plugin dev [folder]        Run the app on this computer, inside a mock AlianHub
      --port <number>                 Port of the mock page, 4170 by default; the app gets the next one
  alianhub-plugin validate [folder]   Check manifest.json against the rules of the marketplace
  alianhub-plugin submit [folder]     Send manifest.json to the marketplace for review
      --notes <text>                  Release notes; without them, this version's changelog entry is used
      --notes-file <file>             Release notes from a file
      --review-notes <text>           A note only the reviewer sees
  alianhub-plugin status [id]         One submission, or all your apps
  alianhub-plugin --version

[folder] is the one with manifest.json; without it, the current one.
submit and status read your key from ${KEY_VARIABLE} and from nowhere else.

Guide: https://docs.alianhub.com/developer/apps/`;

const text = { type: 'string' };

const COMMANDS = {
    dev: {
        options: { port: text },
        run: async (context) => (await import('./dev/index.js')).dev(context),
    },
    validate: {
        run: async (context) => (await import('./validate.js')).validate(context),
    },
    submit: {
        options: { notes: text, 'notes-file': text, 'review-notes': text },
        run: async (context) => (await import('./submissions.js')).submit(context),
    },
    status: {
        run: async ({ argument, ...context }) => (await import('./submissions.js')).status({ ...context, id: argument }),
    },
};

const versionOf = () => JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

function parse(options, args) {
    try {
        return parseArgs({ args, options, allowPositionals: true });
    } catch (error) {
        throw new UsageError(error.message.split('. To specify')[0].replace(/\.?$/, '.'));
    }
}

export async function main(args, { env = process.env, out = console.log, err = console.error } = {}) {
    try {
        // Printing the argument back, as any other mistake would, puts the key in a log.
        if (args.some((arg) => arg.includes('ahd_'))) {
            throw new UsageError(`A developer key was passed as an argument, where a shell history or a build log keeps it. Set ${KEY_VARIABLE} instead, and revoke that key.`);
        }
        const [name, ...rest] = args;
        if (!name || name === 'help' || args.includes('--help') || args.includes('-h')) {
            out(HELP);
            return name ? 0 : 2;
        }
        if (name === '--version' || name === '-v') {
            out(versionOf());
            return 0;
        }
        if (!Object.hasOwn(COMMANDS, name)) throw new UsageError(`There is no command "${name}".`);
        const command = COMMANDS[name];
        const { values, positionals } = parse(command.options || {}, rest);
        if (positionals.length > 1) throw new UsageError(`${name} takes one argument at most.`);
        const [argument] = positionals;
        return await command.run({ argument, folder: resolve(argument || '.'), values, env, out, err });
    } catch (error) {
        if (!(error instanceof CliError)) throw error;
        err(error.message);
        if (error instanceof UsageError) err('Run "alianhub-plugin --help" to see how it is used.');
        return error instanceof UsageError ? 2 : 1;
    }
}
