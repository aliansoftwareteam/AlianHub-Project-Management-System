# Google Workspace MCP connectors setup (Gmail, Docs, Sheets, Slides, Tasks)

Gmail, Google Docs, Google Sheets, Google Slides and Google Tasks each have their own Google-run MCP server. Each member connects their own Google account to each app they want, and AI uses the tools that server lists for that member. Writes wait for the member's approval unless they allow them (see [mcp-apps.md](mcp-apps.md)).

| App | Name in `CONNECTORS` | MCP server | MCP API to enable | Product API to enable | Scopes AlianHub asks for |
|---|---|---|---|---|---|
| Gmail | `gmail` | `https://gmailmcp.googleapis.com/mcp/v1` | `gmailmcp.googleapis.com` | `gmail.googleapis.com` | `gmail.readonly`, `gmail.compose` |
| Google Docs | `googledocs` | `https://docsmcp.googleapis.com/mcp/v1` | `docsmcp.googleapis.com` | `docs.googleapis.com`, `drive.googleapis.com` | `documents` |
| Google Sheets | `googlesheets` | `https://sheetsmcp.googleapis.com/mcp/v1` | `sheetsmcp.googleapis.com` | `sheets.googleapis.com`, `drive.googleapis.com` | `spreadsheets` |
| Google Slides | `googleslides` | `https://slidesmcp.googleapis.com/mcp/v1` | `slidesmcp.googleapis.com` | `slides.googleapis.com`, `drive.googleapis.com` | `presentations` |
| Google Tasks | `googletasks` | `https://tasksmcp.googleapis.com/mcp/v1` | `tasksmcp.googleapis.com` | none | `tasks` |

Every app also asks for `openid` and `email`, to name the connected account. Scopes are under `https://www.googleapis.com/auth/`.

These connectors are separate from the `google` connector (Calendar, Meet and Drive over Google's REST APIs, [google.md](google.md)), which stays as it is.

## 1. Create the Google Cloud project and client

1. In the [Google Cloud console](https://console.cloud.google.com), pick or create a project.
2. Enable the MCP API and product API of each app you want, from the table above, for example:
   `gcloud services enable gmailmcp.googleapis.com gmail.googleapis.com docsmcp.googleapis.com docs.googleapis.com drive.googleapis.com --project=<PROJECT_ID>`
3. Open **Google Auth Platform**. Under **Branding**, name the app "AlianHub". Under **Audience**, pick **Internal** if only people of your own Google Workspace organisation will connect; otherwise **External**. Under **Data Access**, add the scopes of each app you want.
4. Under **Clients**, create a client of type **Web application** and tick **Use this client for an AI-powered agent**. Without that setting Google answers every MCP call with a generic `invalid token`.
5. Add one **Authorized redirect URI** per app: `<APIURL>/api/v1/connector-oauth/<name>/callback`, where `<name>` is the name in `CONNECTORS`, for example `https://pm.example.com/api/v1/connector-oauth/gmail/callback`. For development, `http://localhost:4000/api/v1/connector-oauth/gmail/callback` works.
6. Copy the client id and secret.

Gmail's scopes are restricted. An **External** app that people outside your organisation use needs Google's verification and a security assessment before it leaves testing; until then only its listed test users can connect. An **Internal** app needs neither.

## 2. Configure AlianHub

One client can serve all five apps: set the same id and secret for each app you turn on.

```env
CONNECTORS=gmail,googledocs,googlesheets,googleslides,googletasks
CONNECTOR_GMAIL_CLIENT_ID="1234-abcd.apps.googleusercontent.com"
CONNECTOR_GMAIL_CLIENT_SECRET="…"
CONNECTOR_GOOGLEDOCS_CLIENT_ID="1234-abcd.apps.googleusercontent.com"
CONNECTOR_GOOGLEDOCS_CLIENT_SECRET="…"
# …and the same for GOOGLESHEETS, GOOGLESLIDES and GOOGLETASKS
APIURL="https://pm.example.com/"
SECRETS_STORE=on
SECRETS_KEY="…at least 32 characters…"
AGENT_TAINT_ROUTING=on
```

An app with no client set is not offered, and the server names it in one startup log line. A workspace owner or admin can set the company's own client instead (`PUT /api/v2/connectors/apps/<name>`); it then replaces the instance client for that workspace. If `AGENT_EGRESS_ALLOWLIST` is on and the workspace has a host list, add `accounts.google.com`, `oauth2.googleapis.com` and each app's MCP host.

## Disconnecting

AlianHub does not revoke the grant at Google when a member disconnects one of these apps, because Google revokes a grant for the whole client, which would also end the member's other Google Workspace connections that share it. A member who wants to remove AlianHub's access entirely does so at [myaccount.google.com/connections](https://myaccount.google.com/connections).
