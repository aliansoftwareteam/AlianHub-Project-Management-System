/* Migration 089 turns a connection's old `toolsOff` keys into Blocked permissions. Task 115 dropped the built-in tools
 * of the MCP apps for the ones their servers list, so each dropped key must be renamed to the server tool it called:
 * a key left out keeps the member's choice under a name no listed tool will ever have, and the tool runs again. */
const { RENAMED } = require('../migrations/089-connector-tool-permissions');
const tools = require('../Modules/Connectors/tools');
const connectionTools = require('../Modules/Connectors/connectionTools');

// Every built-in MCP tool before task 115, with the server tool it called.
const DROPPED = Object.freeze({
    'canva.designs.search': 'search-designs',
    'canva.design.read': 'get-design-content',
    'dropbox.files.search': 'search',
    'dropbox.file.read': 'fetch',
    'github.pull_request.read': 'pull_request_read',
    'github.pull_request.checks': 'pull_request_read',
    'github.pull_requests.search': 'search_pull_requests',
    'github.issue.read': 'issue_read',
    'github.issue.comment': 'add_issue_comment',
    'hubspot.crm.search': 'search_crm_objects',
    'hubspot.crm.read': 'get_crm_objects',
    'notion.pages.search': 'notion-search',
    'notion.page.read': 'notion-fetch',
    'notion.page.create': 'notion-create-pages',
    'supabase.projects.list': 'list_projects',
    'supabase.project.read': 'get_project',
    'supabase.tables.list': 'list_tables',
    'upwork.contracts.list': 'list_contracts',
    'upwork.jobs.search': 'search_jobs',
    'wisprflow.meetings.search': 'search_meetings',
    'wisprflow.meeting.read': 'get_meeting',
});

const providerOf = (key) => key.split('.')[0];
const catalogKeys = new Set(tools.all().filter((tool) => !tool.custom).map((tool) => tool.key));

describe('migration 089 renamed keys', () => {
    it('cover every built-in MCP tool that was dropped, and nothing else', () => {
        expect(Object.keys(RENAMED).sort()).toEqual(Object.keys(DROPPED).sort());
    });

    it('name the server tool each dropped key called, on the same app', () => {
        const wrong = Object.entries(DROPPED)
            .filter(([key, tool]) => RENAMED[key] !== connectionTools.keyOf(providerOf(key), tool))
            .map(([key]) => `${key} -> ${RENAMED[key]}`);
        expect(wrong).toEqual([]);
    });

    it('rename only keys the catalog no longer has, into apps whose servers list their tools', () => {
        expect(Object.keys(RENAMED).filter((key) => catalogKeys.has(key))).toEqual([]);
        const providers = [...new Set(Object.keys(RENAMED).map(providerOf))];
        expect(providers.filter((provider) => !connectionTools.liveDefinition(provider))).toEqual([]);
        expect([...catalogKeys].filter((key) => providers.includes(providerOf(key)))).toEqual([]);
    });
});
