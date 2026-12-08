# Zoom connector setup

Zoom runs an MCP server at `https://mcp.zoom.us/mcp/zoom/streamable`. Each member connects their own Zoom account, and AI uses the tools Zoom lists for them, for example scheduling a meeting from a task and reading its recording and notes. Writes wait for the member's approval unless they allow them (see [mcp-apps.md](mcp-apps.md)).

Zoom registers no clients itself, so AlianHub uses an app created once in the Zoom App Marketplace. Zoom's token endpoint takes the app's id and secret only as HTTP Basic, which AlianHub sends for Zoom.

## 1. Create the Zoom app

1. In the [Zoom App Marketplace](https://marketplace.zoom.us), choose **Develop › Build App**, pick **General app** and create it, user-managed.
2. Under **Basic Information › OAuth Information**, set the OAuth redirect URL to `<APIURL>/api/v1/connector-oauth/zoom/callback`, for example `https://pm.example.com/api/v1/connector-oauth/zoom/callback`, and add it to the allow list.
3. Under **Scopes**, add the scopes of the Zoom MCP tools you want. Zoom's MCP server lists these, for example:
   - Meetings: `meeting:read:search`, `meeting:write:meeting`, `meeting:update:meeting`, `meeting:read:assets`
   - Recordings: `cloud_recording:read:list_user_recordings`, `cloud_recording:read:content`
   - Notes and Docs: `my_notes:read:content`, `docs:read:export`

   AlianHub asks for no scope by name: Zoom grants the ones ticked here.
4. Copy the **Client ID** and **Client Secret** from **Basic Information › App Credentials**.

A user-managed app that only your own Zoom account's users connect works without publishing. To let people of other Zoom accounts connect, submit it for Zoom's review and publish it.

## 2. Configure AlianHub

```env
CONNECTORS=zoom
CONNECTOR_ZOOM_CLIENT_ID="…"
CONNECTOR_ZOOM_CLIENT_SECRET="…"
APIURL="https://pm.example.com/"
SECRETS_STORE=on
SECRETS_KEY="…at least 32 characters…"
AGENT_TAINT_ROUTING=on
```

Without both variables Zoom is offered only to a workspace that set its own app (`PUT /api/v2/connectors/apps/zoom`), which then replaces the instance app for that workspace. If `AGENT_EGRESS_ALLOWLIST` is on and the workspace has a host list, add `mcp.zoom.us` and `zoom.us`.

Zoom has no revocation endpoint in its sign-in metadata, so AlianHub does not revoke the token when a member disconnects. A member removes AlianHub's access in the Zoom App Marketplace under **Manage › Added Apps**.
