const lifecycle = require('../../Plugins/helpers/lifecycle');
const { FLAGS, enabled } = require('./flags');

const APPS = Object.freeze({
    image: require('./image'),
    developer: require('./developer'),
    text: require('./text'),
    data: require('./data'),
});

const OFF = -32004;
const refuse = (message) => Object.assign(new Error(message), { code: OFF });

/* Unlike PDF Tools these are installed from the Marketplace, so a workspace without the plugin has them off. */
async function refuseUnlessOn(companyId, app) {
    const plugin = await lifecycle.getPlugin(companyId, app.PLUGIN);
    if (!plugin || plugin.status !== 'active') throw refuse(`${app.NAME} is not installed and active in this workspace. An admin can install it from the Marketplace.`);
    if (plugin.config?.[app.CONFIG_KEY] === false) throw refuse(`${app.NAME} is turned off for agents in this workspace.`);
}

const gated = (app) => (tool) => ({
    ...tool,
    run: async (ctx, args, vis) => {
        await refuseUnlessOn(ctx.companyId, app);
        return tool.run(ctx, args, vis);
    },
});

const toolsOf = (key) => APPS[key].TOOLS.map(gated(APPS[key]));

const TOOLS = Object.keys(APPS).flatMap(toolsOf);

const offered = () => Object.keys(APPS).filter(enabled).flatMap((key) => TOOLS.filter((tool) => APPS[key].TOOLS.some((own) => own.name === tool.name)));

const SCOPES = Object.freeze(Object.assign({}, ...Object.values(APPS).map((app) => app.SCOPES)));

module.exports = { APPS, FLAGS, TOOLS, SCOPES, enabled, offered, refuseUnlessOn };
