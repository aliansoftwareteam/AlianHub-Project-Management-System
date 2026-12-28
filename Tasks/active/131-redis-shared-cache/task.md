---
id: 131
title: Shared cache on Redis, and several servers together
status: active
priority: high
depends_on: []
created: 2026-12-23
---

# 131 — Shared cache on Redis, and several servers together

This file records the decisions and what was built.

## Goal

Saved copies, login links, AI plans, rate limits and call state survive a restart and are shared by every server of an install. Two servers on one Redis and one MongoDB behave as one.

## Decisions by the owner

1. Redis is optional. Without `REDIS_URL` everything stays in memory, as before.
2. The bundled container is Redis, not Valkey.
3. Phase 3 (several servers) is part of this task.

## Scope

- **Phase 1:** `Config/cache` with a memory and a Redis driver, login links, single sign-on state, AI plans, rate limits, Redis on the Instance page with "Clear cache", an optional Compose profile.
- **Phase 2:** every use of the old in-process cache goes through `Config/cache` and is awaited; every entry expires, after 24 hours at most; password and token fields stay out of cached user records.
- **Phase 3:** live updates, calls, progress and settings reach every server; a scheduled job runs on one.

## Out of scope

Per API key limits, grouped emails, BullMQ, and setting up a second server.

## Design

- **Two promises.** `cache.*` fails soft: when Redis is away a read is a miss and the caller asks MongoDB. `cache.durable(kind)` refuses with `CACHE_UNAVAILABLE`, for what cannot be rebuilt: `auth`, `plan`, `rate`, `lock`, `call`, `agents`.
- **After an outage, or a start without Redis,** the saved copies are cleared before they are read again. Sign-in data and counters stay.
- **Keys** carry the prefix and the instance id. A saved copy carries the version that wrote it in its value, so another version never reads it, and a clear on one server reaches every version. A backup restore clears this instance's keys only.
- **Session, role and membership checks** may answer from a server's own copy for up to 5 seconds.

### Different from the PRD: no `@socket.io/redis-adapter`

The adapter forwards what is sent to a room. AlianHub checks the reader of each update per socket, on the server that holds the socket, so a forwarded room message would skip that check. Instead `Config/cache/relay.js` carries the app event itself, and each server checks and delivers it to its own sockets. Only listeners registered with `onAnyServer` hear a carried event, so automations, webhooks and emails still run once.

### When Redis is away and there are several servers

A scheduled job runs without its lock, so it may run on more than one server. Skipping it instead would lose reminders.

## Acceptance criteria

- [x] No `REDIS_URL`: works in memory, no new service needed
- [x] Redis away at boot or later: the app starts and keeps working; login links and single sign-on ask people to try again
- [x] A login link opens once, and three are sent per address in 10 minutes, on both drivers
- [x] `REDIS_URL` is in no log line and no API answer
- [x] An unawaited cache call fails `tests/conventions/shared-cache.test.js`
- [x] Two real server processes on one Redis and one MongoDB: session, live update and maintenance mode are shared, and stopping one leaves the other working
- [x] A single sign-on and an AI plan started before a restart finish after it, once
- [x] Scripts that change the database clear the saved copies in Redis (`scripts/lib/savedCopies.js`)
- [x] A removed member is turned away on the other server within 5 seconds
- [x] The same checks against a real Redis (`redis:8-alpine`)
- [x] The Compose Redis profile started, and the app reached it from the host
- [ ] The app container and the Redis container started together from Compose

## Still different from the PRD

- Some keys that belong to a company name a project or a person instead of the company, for example `projectRules:<projectId>` and `dashboard_<userId>`. Their ids are unique, so nothing is shared by mistake.
- Phase 2 is in one branch, not one pull request per module group.
- Single sign-on was tested with a stand-in for the provider, and a call between two servers without real browsers.
