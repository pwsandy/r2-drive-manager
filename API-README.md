# R2 Drive API

### Overview
- Base path: `/api`
- Stack: Cloudflare Workers (Hono) + D1 for bucket configs; R2 via S3 SigV4 for object ops.
- Auth: Username/password from env (`DRIVE_USERNAME`, `DRIVE_PASS`), JWT stored in HttpOnly cookie `r2_token`.

### Conventions
- Success: `{ ok: true, ... }` / Failure: `{ ok: false, message?, status? }`.
- Dates are ISO strings. Authorization applies to all endpoints except `/api/auth/*` via `Authorization: Bearer <token>` or cookie.

### Auth
- `POST /api/auth/token`
  - Body: `{ key: string, secret: string }`
  - Issues JWT (HS256) and sets `r2_token` cookie. Response: `{ ok: true, user: { key, token } }`.
- `ALL /api/auth/verify`
  - Checks `Authorization: Bearer`, `?token=` or cookie. Response: `{ ok: true }` if valid.
- `POST /api/auth/logout`
  - Clears `r2_token` cookie. Response: `{ ok: true }`.

### Buckets
- `GET /api/buckets`
  - Returns configured buckets: `{ id, label, name, endpoint, region, visibility, publicUrl, createdAt }[]`.
- `POST /api/buckets`
  - Body: `{ label?, name, endpoint, accessKey, secretKey, region, visibility: "public"|"private", publicUrl? }`
  - Validates R2 connectivity (SigV4 ListV2) before insert. Response includes saved bucket (without secrets).
- `PUT /api/buckets/:id`
  - Same fields as POST (patch-like). Validates connectivity before update.
- `DELETE /api/buckets/:id`
  - Removes config from D1 (does not touch the actual R2 bucket).

### Files
- `GET /api/files/:bucketId`
  - Query: `prefix?`, `token?`, `max?=1000`
  - Lists with delimiter `/`: `{ ok: true, prefix, files: [{ key, size, lastModified }], folders: [{ prefix }], token? }`.
- `POST /api/files/:bucketId/upload`
  - multipart/form-data: `file`, `key`, `contentType?`. Streams with XHR; uses `UNSIGNED-PAYLOAD` for SigV4.
- `POST /api/files/:bucketId/folders`
  - Body: `{ prefix }` (trailing `/` required). Creates zero-byte placeholder object.
- `DELETE /api/files/:bucketId`
  - Query: `key`. Deletes object (200/204 -> `{ ok: true }`).
- `GET /api/files/:bucketId/download`
  - Query: `key`. Proxies download; adds `Content-Disposition` if missing.

### UI Notes
- Bucket visibility badges: Public (green), Private (blue).
- Connection status per bucket is derived from `GET /api/files/:id?max=1`: 200 -> Alive (green), otherwise Not Connected (red).
- When S3 returns XML errors, the UI extracts `<Message>` and shows it in toasts.

### Environment
- `DRIVE_USERNAME`, `DRIVE_PASS`: Login credentials.
- `SESSION_SIGNING_KEY`: HS256 secret for JWT.
- `COOKIE_SECURE` (optional): set to `false` during local dev to allow non-secure cookies.
