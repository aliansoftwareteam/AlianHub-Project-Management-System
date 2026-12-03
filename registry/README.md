# AlianHub Registry

Standalone service that receives anonymous telemetry pings from AlianHub instances and exposes aggregate statistics.

## Quick start

```bash
cd registry
npm install
REGISTRY_MONGO_URL="mongodb://localhost:27017/alianhub-registry" npm start
```

The server listens on port 3500 by default (`REGISTRY_PORT`).

## Environment variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `REGISTRY_PORT` | `3500` | HTTP listen port |
| `REGISTRY_MONGO_URL` | `mongodb://localhost:27017/alianhub-registry` | MongoDB connection string |

## Endpoints

### `POST /v1/telemetry/ping`

Upserts an instance record. Body (JSON):

```json
{
  "instanceId": "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx",
  "version": "14.36.0-beta.59",
  "nodeVersion": "v22.11.0",
  "os": "Linux",
  "platform": "linux"
}
```

- `instanceId` must be a valid UUIDv4.
- All other fields are optional strings, truncated to 128 characters.
- Returns `{ "ok": true }` on success.

### `GET /v1/telemetry/stats`

Returns aggregate statistics:

```json
{
  "total": 142,
  "activeLast30Days": 98,
  "versions": [
    { "version": "14.36.0-beta.59", "count": 45 },
    { "version": "14.35.0", "count": 30 }
  ]
}
```

### `GET /health`

Returns `{ "ok": true }` when the service is running.

## What data is collected

Each ping contains only:

- **Instance UUID** -- a random identifier with no link to any person or company
- **App version** -- the AlianHub release running on the instance
- **Node.js version** -- the runtime version
- **OS type and platform** -- e.g. `Linux` / `linux`

No IP addresses, hostnames, user counts, company names, email addresses or any other personally identifiable information is stored.

## Rate limiting

120 requests per minute per IP, applied globally.
