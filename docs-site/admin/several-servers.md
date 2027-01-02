# Run several servers

One AlianHub server is enough for most installs. Run two or more when you want one to keep working while another restarts, or when one machine is not enough. The servers share one MongoDB and one Redis.

## What you need

| Needed | Why |
|---|---|
| The same `MONGODB_URL` on every server | They work on the same data |
| The same `REDIS_URL` and `REDIS_KEY_PREFIX` on every server | They share the cache and tell each other about changes |
| The same `JWT_SECRET`, `WEBURL` and `APIURL` | A session made on one server is valid on all |
| `STORAGE_TYPE=wasabi` or `s3`, or one shared folder for `storage/` | A file uploaded on one server has to open on the others |
| The same AlianHub version | Each version keeps its own saved copies in Redis |
| A load balancer that keeps a browser on one server (sticky sessions) | Live updates that fall back to long polling need it |

Give every server a `REDIS_URL` before you start the second one. Without Redis two servers do not see each other's changes, and each runs every scheduled job.

If Redis is on another machine, use a password and `rediss://` (TLS).

## What Redis does here

- **Saved copies.** A change made on one server clears the copy all of them read. Sessions, roles and membership may be answered from a server's own copy for up to 5 seconds.
- **Live updates.** Tasks, chat, comments and notifications reach people on every server. Automations, webhooks and emails run once, on the server where the change was made.
- **Calls.** Two people on different servers can call each other.
- **Progress.** The progress of an AI build or a setup shows whichever server does the work.
- **Scheduled jobs.** Each job and each reminder runs on one server. Keep `CRON_ENABLED` the same on all of them.
- **Rate limits.** They count over all servers together.

## When something stops

| What stops | What happens |
|---|---|
| One server | The others keep working. A browser on the stopped server connects to another one through the load balancer. |
| Redis | Every server keeps working from MongoDB. Until Redis is back, a live update reaches only the people on the server where the change was made, a scheduled job may run on more than one server, rate limits count per server, and login links and single sign-on ask people to try again. |

## Running without Redis

A single server works fine without Redis. Leave `REDIS_URL` empty and AlianHub keeps its cache in the server's own memory (node-cache). Everything still works, with these differences:

| What changes | Detail |
|---|---|
| Cache lives in memory | Each server keeps its own copy. A restart empties it and the next read comes from MongoDB. With Redis the copy survives a restart. |
| Login links and single sign-on | They are stored in the cache. Without Redis they are lost on a restart, and the person is asked to try again. |
| AI plans and running calls | Same as login links: lost on a restart. |
| Rate limits | Counted per server. One person behind two servers gets twice the limit. |
| Scheduled jobs | Without Redis every server runs every job. Run a single process (no pm2 cluster mode) to avoid duplicate runs. |
| Live updates | A change reaches only the people connected to the same server. With one server this makes no difference. |
| Calls | Two people must be on the same server to call each other. With one server this makes no difference. |
| Clear saved copies | Clears the server's own memory. No restart needed, nobody is signed out. |

**When Redis is not needed:** a small team on a single server with low traffic. The app reads from MongoDB on the first request after a restart and keeps the answer in memory for the next one; for most installs the difference is not noticeable.

**When to add Redis:** before you start a second server, when you want login links and rate limits to survive a restart, or when you want live updates to reach people on every server. See [Install with Docker: Shared cache on Redis](./install-docker#shared-cache-on-redis-optional).

## Limits

- Settings marked "restart" in the Instance console need a restart of every server.
- After a restore of a backup, restart the other servers.
- Logs and backups are kept per server, and the Logs and Backups screens show those of the server that answers.
- A script from `scripts/` that changes the database clears the saved copies in Redis when it ends. It needs the same `REDIS_URL` as the servers, and says so when it cannot reach Redis. After a change made directly in MongoDB, press **Clear saved copies** on the Instance page, since a restart does not clear them.
