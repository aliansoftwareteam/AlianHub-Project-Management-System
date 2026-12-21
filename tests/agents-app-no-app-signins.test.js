/* AlianHub Agents 18.3: a job reaches connected apps only through the AlianHub server; Claude Code gets no Google or Slack server or sign-in. */
const { buildArgs, jobEnv } = require('../agents-app/main/claude/runner');
const team = require('../agents-app/main/claude/team');

const MCP = 'http://localhost:4000/mcp?companyId=c1';
const APP_WORDS = /google|gmail|slack|oauth|refresh_token|client_secret|xox[abpr]-|ya29\.|GOCSPX-/i;

/* What a server could send with the passes; anything beyond token, name and role must be dropped. */
const passes = [
    { agentId: 'a-lead', name: 'Planner', role: 'lead', token: 'ahp_lead_pass_for_the_test_00001', connectors: [{ provider: 'google', clientSecret: 'GOCSPX-canary' }] },
    { agentId: 'a-wri', name: 'Writer', role: 'helper', token: 'ahp_writer_pass_for_the_test_0001', connectors: [{ provider: 'slack', refreshToken: 'xoxe-canary' }] },
];

const argValue = (args, flag) => JSON.parse(args[args.indexOf(flag) + 1]);

describe('18.3 no Google or Slack sign-in on the PC', () => {
    it('a solo job knows one MCP server, AlianHub, and only that one', () => {
        const args = buildArgs({ root: 'D:\\Agents\\job', mcpUrl: MCP, runtime: 'C:\\e.exe', hookFile: 'C:\\h.js' });
        expect(args).toContain('--strict-mcp-config');
        expect(argValue(args, '--mcp-config')).toEqual({ mcpServers: { alianhub: { type: 'http', url: MCP, headers: { Authorization: 'Bearer ${AH_PASS_LEAD}' } } } });
        expect(args.join(' ')).not.toMatch(APP_WORDS);
    });

    it('a team job gives each helper only its own AlianHub server, at the same address, whatever came with the passes', () => {
        const planned = team.planTeam({ passes });
        const options = team.teamJobOptions({ team: planned, mcpUrl: MCP });
        const args = buildArgs({ root: 'D:\\Agents\\job', mcpUrl: MCP, runtime: 'C:\\e.exe', hookFile: 'C:\\h.js', agents: options.agents, helperServers: options.helperServers });
        const servers = [
            ...Object.entries(argValue(args, '--mcp-config').mcpServers),
            ...Object.values(argValue(args, '--agents')).flatMap((agent) => (agent.mcpServers || []).flatMap(Object.entries)),
        ];
        expect(servers.map(([name]) => name)).toEqual(['alianhub', 'ah_writer']);
        servers.forEach(([, server]) => expect(server).toEqual({ type: 'http', url: MCP, headers: { Authorization: expect.stringMatching(/^Bearer \$\{AH_PASS_[A-Z_]+\}$/) } }));
        expect(args.join(' ')).not.toMatch(APP_WORDS);
        expect(JSON.stringify(options)).not.toMatch(/canary/);
    });

    it('adds no app sign-in to the job\'s environment', () => {
        const base = { PATH: 'x' };
        const env = jobEnv({ baseEnv: base, pass: passes[0].token, helperPasses: team.helperPasses(team.planTeam({ passes })), root: 'D:\\Agents\\job' });
        expect(Object.keys(env).filter((name) => !(name in base)).sort()).toEqual(['AH_COPIES_ROOT', 'AH_FENCE_ROOT', 'AH_PASS_LEAD', 'AH_PASS_WRITER', 'ELECTRON_RUN_AS_NODE']);
        expect(JSON.stringify(env)).not.toMatch(APP_WORDS);
    });
});
