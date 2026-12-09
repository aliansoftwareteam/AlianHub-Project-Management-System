# Apps reached through their own MCP servers

Notion, GitHub, Supabase, Upwork, Wispr Flow, Dropbox (AI tools), HubSpot, Canva, the apps of tasks 124 to 126 each run an MCP server. AlianHub calls it as the member, with that member's own token (Microsoft Learn and Context7 need no sign-in, so no token is sent), and offers the tools that server lists for that member's connection right now. The member sets how AI may use each tool. Google ([google.md](google.md)) and Slack ([slack.md](slack.md)) are built connectors and have their own pages.

## What an install sets

| App | Name in `CONNECTORS` | Set up | Notes |
|---|---|---|---|
| Notion | `notion` | Nothing | Registers itself once per workspace |
| Supabase | `supabase` | Nothing | Registers itself, as a confidential client; read access only |
| Upwork | `upwork` | Nothing | Registers itself; sign-in runs on www.upwork.com |
| Wispr Flow | `wisprflow` | Nothing | Registers itself; meeting notes and transcripts, not dictation; needs Notetaker on the person's account |
| Canva | `canva` | Nothing, or a Canva developer-portal app | Canva may admit only approved clients; then set `CONNECTOR_CANVA_CLIENT_ID` and `_SECRET` |
| GitHub | `github` | A GitHub App, or members' own tokens | See [github.md](github.md) |
| HubSpot | `hubspot` | An "MCP auth app" | HubSpot → Development → MCP Auth Apps; redirect URL `<APIURL>/api/v1/connector-oauth/hubspot/callback`; set `CONNECTOR_HUBSPOT_CLIENT_ID` and `_SECRET` |
| Dropbox | `dropbox` | The Dropbox app the attachment picker already uses | One connection serves the picker and the AI; see [dropbox.md](dropbox.md) |
| Granola | `granola` | Nothing | Registers itself; OpenID account |
| Fireflies.ai | `fireflies` | Nothing | Registers itself; reads transcripts and AskFred |
| Miro | `miro` | Nothing | Registers itself, as a confidential client |
| Lucid | `lucid` | Nothing | Registers itself |
| GitLab | `gitlab` | Nothing | Registers itself, as a confidential client; gitlab.com only (self-managed GitLab is not supported yet); a group owner must allow the MCP server |
| Railway | `railway` | Nothing | Registers itself; sign-in runs on backboard.railway.com |
| Cloudflare | `cloudflare` | Nothing | Registers itself; account and user read scopes |
| Webflow | `webflow` | Nothing | Registers itself |
| Neon | `neon` | Nothing | Registers itself; read access only |
| Postman | `postman` | Nothing | Registers itself |
| Hugging Face | `huggingface` | Nothing | Registers itself, as a confidential client |
| Wix | `wix` | Nothing | Registers itself |
| PostHog | `posthog` | Nothing | Registers itself; read scopes only; sign-in runs on oauth.posthog.com |
| Mixpanel | `mixpanel` | Nothing | Registers itself; sign-in runs on mixpanel.com |
| Amplitude | `amplitude` | Nothing | Registers itself; read access only |
| Attio | `attio` | Nothing | Registers itself; sign-in runs on app.attio.com |
| Klaviyo | `klaviyo` | Nothing | Registers itself |
| Ahrefs | `ahrefs` | Nothing | Registers itself as a public client; needs a paid Ahrefs plan. Issues no refresh token (`auth.noRefresh`), so a member reconnects when the access token expires |
| Jotform | `jotform` | Nothing | Registers itself; read access only |
| Gmail, Google Docs, Google Sheets, Google Slides, Google Tasks | `gmail`, `googledocs`, `googlesheets`, `googleslides`, `googletasks` | A Google Cloud OAuth client, which all five may share | Each product's MCP API enabled; set `CONNECTOR_<NAME>_CLIENT_ID` and `_SECRET` per app; see [google-workspace.md](google-workspace.md) |
| Vercel | `vercel` | Nothing, or your own Sign in with Vercel app | Registers itself as a public client; an app set as `CONNECTOR_VERCEL_CLIENT_ID` and `_SECRET` wins; see [vercel.md](vercel.md) |
| Render | `render` | Nothing | Each member pastes a Render API key, sent as a Bearer token; Render's OAuth admits only its own plugins |
| Zoom | `zoom` | A General app in the Zoom App Marketplace | Set `CONNECTOR_ZOOM_CLIENT_ID` and `_SECRET`; Zoom takes the secret only as HTTP Basic; see [zoom.md](zoom.md) |
| Zapier | `zapier` | Nothing | Registers itself; the member's Zapier MCP actions |
| Make | `make` | Nothing | Registers itself, as a confidential client; one sign-in for every zone; Make no longer takes API keys |
| Exa | `exa` | Nothing | Registers itself |
| Firecrawl | `firecrawl` | Nothing | Registers itself; uses the OAuth endpoint `/v2/mcp-oauth` |
| Microsoft Learn | `microsoft_learn` | Nothing | No sign-in; the connection holds no token |
| Context7 | `context7` | Nothing | No sign-in, at Context7's keyless rate limit |
| Zoho Mail, Zoho CRM | `zoho_mail`, `zoho_crm` | Nothing | Each member pastes the server address from the Zoho MCP console; it carries its own key and is kept in the secrets store. A server that asks for Zoho sign-in names its sign-in at that address (`auth.discover`): AlianHub reads it (RFC 9728, RFC 8414), registers with that server once per workspace and opens Zoho sign-in. Only `*.zohomcp.com`, `*.zohomcp.in` and `*.zohomcp.eu` are accepted, with sign-in on `mcp.zoho.com`, `mcp.zoho.in` or `mcp.zoho.eu` |
| n8n | `n8n` | Nothing | n8n Cloud only (`<name>.app.n8n.cloud`); each member pastes the instance-level MCP token. Add a self-hosted n8n as a custom app |

### An address per connection (task 126)

A definition may name variables in `mcp.url`, declared in `mcp.vars`: a fixed list (`choices`), a name of letters, digits, `-` and `_` (`pattern`), or a whole pasted address (`url: true`). Whatever a member gives, the host it makes must be in `egressHosts`; a `*.` entry there admits exactly one more label. A `secret` variable is kept in the secrets store, never on the connection row, and is allowed only for apps with no sign-in or a pasted key. Each call reaches the connection's own host alone. With a workspace egress list, add the `*.` pattern (for example `*.zohomcp.com`) or the member's host.

Microsoft 365 (Teams, OneDrive, SharePoint) and Razorpay from the task 126 list are not built yet; see the task's progress.

On AlianHub Cloud, apps that need a registered app are signed in through the shared sign-in service, so nothing is set per instance.

Every app also needs `SECRETS_STORE` with a usable `SECRETS_KEY`, and `AGENT_TAINT_ROUTING` on. When `AGENT_EGRESS_ALLOWLIST` is on, the app's hosts must be on the workspace's egress list: they are listed in each `Modules/Connectors/providers/<id>/index.js` as `egressHosts`.

## Tools are listed live

A built-in MCP app has no `tools.js`. When AI or the Connectors screen needs the tools, AlianHub lists them from the server with the member's own token, each app on its own timeout, with no cache. Each tool is kept per connection in `connector_connection_tools` under the key `<provider>.<server tool name>`, so a new tool on the server appears without a code change.

- **Read or write** comes from the server's `readOnlyHint`: `true` is a read, anything else a write.
- **Changed**: a tool whose name, description or input differs from what its owner last looked at is marked changed. AI chat still uses it; agents skip it until the owner clicks **Looked at**. The owner is told once per change.
- **Gone**: a tool the server stopped listing is kept as gone and refused, so its permission is back if it returns.
- **Unreachable**: a server that does not answer is shown as unreachable, never as having no tools.

## How AI may use a tool

The connection's owner picks one of four levels per tool in **AI › Customize › Connectors**. Nobody else can change it, an agent never can.

| Level | What happens |
|---|---|
| Always allow | AI uses the tool without asking. The default for reads. |
| Allow for this chat | In an Ask chat, the first call waits on an approval card in the Inbox; once approved, that chat uses the tool again without asking. An agent run and the member's own MCP client have no chat, so they ask every time. |
| Needs approval | Every call waits on an approval card. The default for writes. |
| Blocked | AI is never offered the tool and every call to it is refused. |

An agent run files every write for approval, whatever the level. Changing a level ends every "Allow for this chat" approval of that tool.
