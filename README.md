# GardaVolt BMS IoT Backend

GardaVolt BMS is an IoT backend for monitoring and controlling building devices. It provides a REST API for the dashboard, receives device state and telemetry from ESP32 nodes over MQTT, broadcasts live updates with Socket.IO, and runs automated device schedules.

## Tech stack

- Node.js and TypeScript
- Express and Socket.IO
- Prisma ORM and PostgreSQL
- Eclipse Mosquitto MQTT
- Zod request and message validation

## Prerequisites

- Node.js 20 or newer
- Yarn
- PostgreSQL
- Eclipse Mosquitto MQTT broker

## Quick local setup

Install dependencies and create a local environment file:

```sh
yarn install
cp .env.example .env
```

Set `DATABASE_URL` to your PostgreSQL database. Configure `MQTT_BROKER_URL` and, if required by your broker, `MQTT_USERNAME` and `MQTT_PASSWORD`. Set `JWT_SECRET` to a random value of at least 32 characters. Do not commit `.env`. Adjust `PORT` and `CORS_ORIGIN` if your local setup requires different values.

For an existing installation, follow the photo migration instructions below before applying migrations. For a new installation, apply the Prisma migrations, seed the sample building and user accounts, and start the development server:

```sh
yarn prisma migrate dev
yarn prisma db seed
yarn dev
```

The seed creates a `GARDA-HQ` building and three accounts: `admin` is a `SUPER_ADMIN` with no building assignment, `admin_hq` is a `BUILDING_ADMIN`, and `operator_hq` is an `OPERATOR`. All three accounts use the password `GardaVolt123!`. These credentials are for development only; change them before using seeded accounts in any shared or production environment. The three sample controller nodes are seeded online.

The API is available under `/api/v1`. Except for `GET /api/v1/health`, `POST /api/v1/auth/login`, and `POST /api/v1/auth/reset-password`, routes require a JWT bearer token. Login uses a username. Users can set a six-digit Recovery PIN after confirming their current password, then reset their password with that PIN. Self-service password changes require the current password and matching new-password confirmation. Administrators can set a user's password through user management.

`SUPER_ADMIN` can manage all buildings and users. `BUILDING_ADMIN` is restricted to their assigned building, can edit its name, cover and floor photos, rename, append or remove unused floors, provision its nodes and devices, and can manage its operator accounts. `OPERATOR` can read assigned-building resources, toggle devices, and manage schedules. Login allows 3 failed attempts per 2 minutes per IP, the API allows 300 requests per 15 minutes, and device commands allow 60 requests per minute.

Device toggles persist the requested state before attempting MQTT publication. A zero-watt device or offline controller does not block the state update; the response reports whether the command was published.

## Upgrading an existing backend to P2

Run the following from the BE repository with the same `DATABASE_URL` as the server. If photos are still stored in PostgreSQL, complete the photo export below before deploying migrations.

```sh
yarn build
yarn prisma migrate deploy
yarn prisma migrate status
yarn start
```

Both `yarn dev` and `yarn start` check migration status before starting the API. They require the Prisma CLI and the checked-in migrations. They do not apply migrations automatically. A build regenerates the client without updating the database.

If overview or telemetry returns HTTP 500 with Prisma P2021 (missing table) or P2022 (missing column), check whether `20261220000000_p2_meter_commands` was applied to the active database. This migration adds meter tables and device fields without resetting existing data. Before the first meter sample, expect null watts and timestamps, `powerAvailable: false` and empty history slots.

## Shared building and floor photos

Set `PHOTO_STORAGE_DIR` to a dedicated persistent volume shared by all API instances serving the same database. The default is `storage/photos` relative to the working directory. Keep this directory private and outside static web roots. Back it up together with PostgreSQL. The adapter in `src/storage/photos.ts` stores random WebP keys. Only the key is saved in PostgreSQL.

**Migration from browser storage** — Photos previously saved in `localStorage` cannot be migrated automatically. Upload them again through the building editor. The dashboard shows default illustrations for missing photos.

**Upgrade from database images**

1. Stop all API writers, back up the DB and volume, set the same database and volume for all commands, and run `yarn install --frozen-lockfile` and `yarn build`.
2. Run `yarn photos:export` before `yarn prisma migrate deploy`. Export verifies each existing WebP against the saved file and can be repeated. Resolve validation or storage failures before proceeding. The migration rejects unexported or changed byte arrays before dropping the legacy column. If deployment was attempted prematurely, verify the rollback, run the export, mark the failed migration with `yarn prisma migrate resolve --rolled-back 20261218010000_photo_paths`, then retry deployment.
3. Deploy BE and FE together. Configure the FE with `NEXT_PUBLIC_USE_MOCK=false`. Verify the cover and floor images under both administrator roles and an assigned operator.

**API contract**

POST buildings and PATCH/PUT a building accept `photos` in the existing JSON body. Send only changed targets with `floor` (empty for cover), optional converted `filename` ending in `.webp`, and `data` (static WebP data URL or null to reset). Maximum decoded size is 1 MiB and 16 million pixels per image, with an 8 MiB JSON body limit. Authenticated `GET /api/v1/buildings/:id/photos` returns a map from floor to API-relative path. Add `?cover=1` for the cover alone. Fetch each path against the API base with the bearer token. The binary response is privately cached for five minutes and replacements receive new keys.

Replacements, resets and deletions retire old files after commit. Failed transactions discard staged files. After a process crash or cleanup error, stop writers and run `yarn photos:prune` to review unreferenced files. Verify the database and dedicated volume match before running `yarn photos:prune --apply` offline.

Run `NODE_ENV=test yarn tsx --test tests/*.test.ts` using a disposable migrated PostgreSQL database and separate photo directory on Node 22+ for the WebSocket test.

Send the building's `updatedAt` as `expectedUpdatedAt` to detect stale edits. The floor editor keeps the original order of retained floors and appends new entries. Both admin roles can remove unused floors within their building scope. Operators cannot edit floors.

For PATCH or PUT on `/api/v1/buildings/:id`, send the final nonempty list in `floors` and the original labels to remove in `removedFloors`. Building admins must specify removals explicitly. For example, to remove Storage and keep Lobby, send `{"floors":["Lobby"],"removedFloors":["Storage"]}`.

A floor with any device or controller node returns HTTP 409 (`FLOOR_IN_USE`). Error details include device, node and enabled schedule counts across the requested floors. Disabling a schedule leaves the device in place. A Garda admin can explicitly supply `"moveToFloor":"Lobby"` alongside the removal to relocate affected devices and nodes to a final floor in the same building. Their schedules and logs follow the device IDs. No dependent records are deleted.

Removal also clears stale floor photo references within this building. After commit the server retires the files and sends `building:updated` with the updated building record to the building room and all Garda admins.

Socket.IO events are delivered only to users assigned to the event's building, while `SUPER_ADMIN` users receive events from all buildings. Admin role or building changes disconnect that user's active sockets so updated access takes effect immediately.

Interactive API documentation is available at [http://localhost:4000/api/docs](http://localhost:4000/api/docs), with the raw OpenAPI specification at [http://localhost:4000/api/docs.json](http://localhost:4000/api/docs.json).

## Scripts

| Command | Description |
| --- | --- |
| `yarn dev` | Run the development server with automatic reload |
| `yarn build` | Generate the Prisma client and compile TypeScript |
| `yarn start` | Run the compiled server |
| `yarn prisma db seed` | Seed sample building, device, and user data |
