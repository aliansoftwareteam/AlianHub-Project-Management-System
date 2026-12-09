# Vercel connector setup

Vercel runs an MCP server at `https://mcp.vercel.com/`. Each member connects their own Vercel account, and AI uses the tools Vercel lists for them, for example a project's deploys and their preview links. Writes wait for the member's approval unless they allow them (see [mcp-apps.md](mcp-apps.md)).

## Nothing to set

Add `vercel` to `CONNECTORS`. AlianHub signs itself up with Vercel once per workspace, as a public client bound by PKCE, the first time someone connects, so no Vercel app is needed:

```env
CONNECTORS=vercel
APIURL="https://pm.example.com/"
SECRETS_STORE=on
SECRETS_KEY="…at least 32 characters…"
AGENT_TAINT_ROUTING=on
```

Vercel accepted the sign-up with a `http://localhost` redirect address (checked 2026-12-07). If it refuses your install's redirect address, the Connectors screen says Vercel did not accept AlianHub's sign-up; then set your own app as below. Vercel may also admit only clients it has approved for its MCP server; a refused sign-in is the sign of that.

If `AGENT_EGRESS_ALLOWLIST` is on and the workspace has a host list, add `mcp.vercel.com`, `vercel.com` and `api.vercel.com`.

## Your own Vercel app (optional)

An instance app (`CONNECTOR_VERCEL_CLIENT_ID` and `_SECRET`) or a workspace's own app (`PUT /api/v2/connectors/apps/vercel`) is used instead of the self-registered one.

1. In your Vercel team, open **Settings › Apps** and create a **Sign in with Vercel** app named "AlianHub".
2. Add the callback `<APIURL>/api/v1/connector-oauth/vercel/callback`.
3. Under scopes, allow `openid`, `email` and `offline_access`. Without `offline_access` Vercel sends no refresh token and the connection ends when the first token expires.
4. Create a client secret and set it with the client id.

AlianHub does not revoke the token at Vercel when a member disconnects. A member removes AlianHub's access in Vercel under **Account Settings › Authorized Apps**.
