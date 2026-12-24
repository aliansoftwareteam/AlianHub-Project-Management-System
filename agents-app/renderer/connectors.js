/* The Connectors page: the apps AlianHub offers, grouped as connected or not, each app's tools, and what an agent may
 * do with one. Loaded by the window and by the tests. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Connectors = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const READ = 'read';
  const TOOLS_SHOWN = 6;
  const TITLE_MAX = 120;

  // The same pictures as AlianHub's Connectors page (frontend/src/views/Integrations/ConnectorTile.vue).
  const LOGOS = Object.freeze({
    ahrefs: 'ahrefs.svg', amplitude: 'amplitude.svg', attio: 'attio.svg', canva: 'canva.svg', cloudflare: 'cloudflare.svg', context7: 'context7.svg',
    dropbox: 'dropbox.svg', exa: 'exa.svg', firecrawl: 'firecrawl.svg', fireflies: 'fireflies.png', github: 'github.svg', gitlab: 'gitlab.svg',
    gmail: 'gmail.svg', google: 'google.svg', googledocs: 'googledocs.svg', googlesheets: 'googlesheets.svg', googleslides: 'googleslides.svg',
    googletasks: 'googletasks.svg', granola: 'granola.svg', hubspot: 'hubspot.svg', huggingface: 'huggingface.svg', jotform: 'jotform.png',
    klaviyo: 'klaviyo.png', lucid: 'lucid.svg', make: 'make.svg', microsoft_learn: 'microsoft_learn.svg', miro: 'miro.svg', mixpanel: 'mixpanel.svg',
    n8n: 'n8n.svg', neon: 'neon.svg', notion: 'notion.svg', posthog: 'posthog.svg', postman: 'postman.svg', railway: 'railway.svg',
    render: 'render.svg', slack: 'slack.svg', supabase: 'supabase.svg', upwork: 'upwork.svg', vercel: 'vercel.svg', webflow: 'webflow.svg',
    wisprflow: 'wisprflow.png', wix: 'wix.svg', zapier: 'zapier.svg', zoho_crm: 'zoho.svg', zoho_mail: 'zoho.svg',
  });

  const logoOf = (key) => (Object.hasOwn(LOGOS, String(key)) ? `logos/${LOGOS[key]}` : '');

  const plain = (text) => String(text || '').replace(/\s+/g, ' ').trim();

  const matches = (app, words) => {
    const wanted = plain(words).toLowerCase();
    return !wanted || plain(app.name).toLowerCase().includes(wanted);
  };

  const groupsOf = (apps, words = '') => {
    const shown = (Array.isArray(apps) ? apps : []).filter((app) => matches(app, words));
    return {
      connected: shown.filter((app) => !app.later && app.status === 'ok'),
      notConnected: shown.filter((app) => !app.later && app.status !== 'ok'),
      later: shown.filter((app) => app.later),
    };
  };

  /* A tool AlianHub describes in its own words is named by its first sentence; a tool an app lists by its own name. */
  const toolTitle = (tool) => {
    if (tool.live) {
      const named = plain(String(tool.label || tool.key || '').replace(/[_-]+/g, ' '));
      return (named.charAt(0).toUpperCase() + named.slice(1)).slice(0, TITLE_MAX);
    }
    const sentence = plain(tool.description).split(/(?<=\.)\s/)[0].replace(/\.$/, '');
    return (sentence || plain(tool.label)).slice(0, TITLE_MAX);
  };

  const kindsOf = (app) => {
    const tools = Array.isArray(app.tools) ? app.tools : [];
    return { reads: tools.filter((tool) => tool.kind === READ).length, changes: tools.filter((tool) => tool.kind !== READ).length };
  };

  /* What an agent may do with an app now, as one word for the page. */
  const useOf = (agent, app) => {
    if (!agent || agent.on !== true) return 'off';
    if (agent.partly) return 'partly';
    if (agent.readsOnly) return 'readsOnly';
    const { reads, changes } = kindsOf(app);
    if (!changes) return 'onlyReads';
    if (!reads) return 'onlyChanges';
    return 'whole';
  };

  /* The one other choice an agent that may use an app has: only its reads, or its changes too. */
  const otherChoice = (agent, app) => {
    const use = useOf(agent, app);
    if (use === 'whole') return 'readsOnly';
    if (use === 'readsOnly') return 'whole';
    return '';
  };

  return { READ, TOOLS_SHOWN, LOGOS, logoOf, matches, groupsOf, toolTitle, kindsOf, useOf, otherChoice };
});
