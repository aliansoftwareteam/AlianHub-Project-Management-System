# Apps reached through their own MCP servers

Notion, GitHub, Supabase, Upwork, Wispr Flow, Dropbox (AI tools), HubSpot and Canva each run an MCP server. AlianHub calls it as the member, with that member's own token, and offers the tools that server lists for that member's connection right now. The member sets how AI may use each tool. Google ([google.md](google.md)), Slack ([slack.md](slack.md)) and Outlook are built connectors and have their own pages.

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
