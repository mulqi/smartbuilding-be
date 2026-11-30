# GardaVolt BMS — Backend Architecture & Specification (`smartbuilding-be`)

## 1. System Overview & Runtime Environment

`smartbuilding-be` is an industrial-grade Building Management System (BMS) backend designed to bridge a Next.js web dashboard (`smartbuilding-fe`) and ESP32 IoT relay/sensor nodes.

- **Development Environment:** Local Linux machine (Pop!\_OS) running PostgreSQL (`localhost:5432`) and Eclipse Mosquitto MQTT broker (`mqtt://localhost:1883`).
- **Production Target:** Self-hosted Linux VPS using identical architecture, switched purely via `.env` variables (HTTPS reverse proxy + MQTTS TLS on port `8883`).
- **Package Manager:** Yarn (`yarn`) — strictly avoid `npm` lockfiles or commands.

## 2. Core Tech Stack

- **Runtime & Language:** Node.js (v20+) with TypeScript (`strict: true`, `moduleResolution: "node"`).
- **HTTP & Realtime Server:** Express.js (`cors`, `helmet`, `morgan`) attached to a native Node `http.Server` shared with **Socket.IO**.
- **Database & ORM:** PostgreSQL (`gardavolt_bms`) managed exclusively via **Prisma ORM** (`prisma/schema.prisma`).
- **IoT Messaging:** `mqtt` client connecting to Eclipse Mosquitto.
- **Task Scheduler:** `node-cron` for timezone-aware automated device schedules.
- **Validation & Error Handling:** `zod` for all HTTP request bodies/params/queries and incoming MQTT JSON payloads.

## 3. Directory Blueprint (`smartbuilding-be/`)

```text
smartbuilding-be/
├── prisma/
│   ├── schema.prisma               # Single source of truth for PostgreSQL schema
│   └── seed.ts                     # Idempotent initial seed (1 Building, 3 Floors, ESP32 Nodes, Devices)
├── src/
│   ├── config/
│   │   ├── env.ts                  # Zod-validated environment configuration
│   │   ├── prisma.ts               # Singleton PrismaClient instance
│   │   └── mqtt.ts                 # MQTT client lifecycle, topic subscriptions, LWT & auto-reconnect
│   ├── modules/
│   │   ├── buildings/
│   │   │   ├── building.controller.ts
│   │   │   ├── building.service.ts
│   │   │   └── building.routes.ts
│   │   ├── nodes/
│   │   │   ├── node.controller.ts
│   │   │   ├── node.service.ts
│   │   │   ├── node.schema.ts
│   │   │   └── node.routes.ts
│   │   ├── devices/
│   │   │   ├── device.controller.ts
│   │   │   ├── device.service.ts
│   │   │   ├── device.schema.ts
│   │   │   └── device.routes.ts
│   │   ├── schedules/
│   │   │   ├── schedule.controller.ts
│   │   │   ├── schedule.service.ts
│   │   │   ├── schedule.schema.ts
│   │   │   ├── schedule.cron.ts    # Minute-by-minute cron evaluator
│   │   │   └── schedule.routes.ts
│   │   └── telemetry/
│   │       ├── telemetry.controller.ts
│   │       ├── telemetry.service.ts # Hourly UPSERT energy aggregation & summary queries
│   │       └── telemetry.routes.ts
│   ├── realtime/
│   │   └── socket.ts               # Socket.IO server singleton & typed event emitters
│   ├── middlewares/
│   │   ├── errorHandler.ts         # Centralized HTTP + Zod + Prisma error formatter
│   │   └── validate.ts             # Reusable Express Zod validation middleware
│   ├── utils/
│   │   ├── apiResponse.ts          # Standardized JSON envelope helpers
│   │   └── mqttTopics.ts           # Deterministic MQTT topic builder & parser
│   ├── app.ts                      # Express app setup, security middlewares & `/api/v1` router
│   └── server.ts                   # Entry point: boots Prisma, MQTT, Cron, and HTTP/Socket server
├── .env
├── .env.example
├── .gitignore
├── BACKEND.md
├── package.json
└── tsconfig.json
```

## 4. Storage-Efficient Database Design Rules

1. **Hardware vs. Channel Separation:** Network metadata (`ipAddress`, `wifiRssi`, `isOnline`, `lastSeenAt`) lives on `ControllerNode` (representing one physical ESP32 board), never duplicated across individual `Device` rows.
2. **Zero Stored MQTT Topic Strings:** MQTT topics are never persisted in PostgreSQL columns. `src/utils/mqttTopics.ts` deterministically constructs and parses topics from `building.code`, `node.hardwareUid`, and `device.channel`.
3. **Hourly Energy Rollup (`HourlyEnergyLog`):** Raw telemetry packets arriving every 30–60 seconds are aggregated into **1 row per device per hour** (`recordedHour` truncated to `YYYY-MM-DD HH:00:00.000Z`) using atomic Prisma `upsert` operations, keeping VPS storage footprint minimal.
4. **Targeted Indexing:** Composite indexes on `(buildingId, floorNumber)`, `(nodeId, channel)` unique constraint, `(isEnabled, timeOfDay)`, and `(deviceId, createdAt DESC)`.

## 5. MQTT Topic & Payload Specification

Base namespace: `gardavolt/{buildingCode}/{hardwareUid}`

| Direction             | Topic Pattern                                                | QoS | Retain  | JSON Payload Schema & Behavior                                                                                                                                                                                       |
| :-------------------- | :----------------------------------------------------------- | :-: | :-----: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BE -> ESP32**       | `gardavolt/{buildingCode}/{hardwareUid}/ch{channel}/command` | `1` | `false` | `{"state":"ON"\|"OFF","correlationId":"string","timestamp":"ISO8601"}` — Dispatched on dashboard toggle or cron schedule execution.                                                                                  |
| **ESP32 -> BE**       | `gardavolt/{buildingCode}/{hardwareUid}/ch{channel}/state`   | `1` | `true`  | `{"state":"ON"\|"OFF","watt":number?,"source":"PHYSICAL_SWITCH"\|"COMMAND_ACK"?}` — Confirms physical relay switch; updates `Device.state`, writes `ActivityLog`, and broadcasts via Socket.IO.                      |
| **ESP32 -> BE**       | `gardavolt/{buildingCode}/{hardwareUid}/telemetry`           | `0` | `false` | `{"channels":[{"ch":number,"watt":number}]}` — Periodic power reading; updates `Device.currentWatt` and upserts `HourlyEnergyLog`.                                                                                   |
| **ESP32 / LWT -> BE** | `gardavolt/{buildingCode}/{hardwareUid}/status`              | `1` | `true`  | `{"online":boolean,"ip":"string"?,"rssi":number?}` — Online heartbeat or broker Last Will & Testament (`{"online":false}`) on unexpected disconnect; updates `ControllerNode` and emits Socket.IO node status event. |

_Wildcard Subscriptions on Backend Boot:_

- `gardavolt/+/+/+/state`
- `gardavolt/+/+/telemetry`
- `gardavolt/+/+/status`

## 6. REST API Specification (`/api/v1`)

All HTTP responses follow a uniform JSON envelope:

- **Success:** `{ "success": true, "data": <T>, "meta"?: <PaginationOrSummary> }`
- **Error:** `{ "success": false, "error": { "code": "STRING_CODE", "message": "Human readable message", "details"?: <ZodIssues> } }`

Interactive Swagger UI documentation is available at `GET /api/docs`; the raw OpenAPI specification is served at `GET /api/docs.json`.

### Endpoints

1. **System Health**
   - `GET /api/v1/health` — Returns server uptime, PostgreSQL connectivity status (`SELECT 1`), and MQTT broker connection state (`connected: boolean`).
2. **Buildings & Floor Overview**
   - `GET /api/v1/buildings` — List all registered buildings.
   - `GET /api/v1/buildings/:buildingId/overview` — Returns building metadata, summary metrics (total devices, active devices, online nodes, total current watts), and devices grouped by `floorNumber` (ordered ascending) including parent `node` online status.
3. **Controller Nodes (ESP32 Provisioning)**
   - `GET /api/v1/nodes?buildingId=...` — List ESP32 controller nodes with attached device counts.
   - `POST /api/v1/nodes` — Register a new ESP32 board (`buildingId`, `hardwareUid`, `name`, `floorNumber`). Returns `409 Conflict` if `hardwareUid` already exists.
   - `DELETE /api/v1/nodes/:id` — Remove controller node and cascade delete its channels.
4. **Devices (Actuators / Relays)**
   - `GET /api/v1/devices?buildingId=...&floorNumber=...&category=...` — Filterable list of devices.
   - `POST /api/v1/devices` — Provision a new device on an existing `ControllerNode` (`buildingId`, `nodeId`, `channel`, `name`, `roomZone`, `floorNumber`, `category`, `ratedWatt`). Validates `channel` uniqueness per `nodeId`.
   - `PATCH /api/v1/devices/:id` — Update device metadata (`name`, `roomZone`, `category`, `ratedWatt`).
   - `PATCH /api/v1/devices/:id/toggle` — Body: `{ "state": "ON" | "OFF" }`. Publishes MQTT command to `gardavolt/{buildingCode}/{hardwareUid}/ch{channel}/command`, optimistically updates `Device.state` & `currentWatt` (using `ratedWatt` fallback when `ON` if no live sensor reading exists), logs `ActivityLog` (`source: "DASHBOARD"`), and emits Socket.IO `device:updated`.
   - `DELETE /api/v1/devices/:id` — Delete device record.
5. **Automation Schedules**
   - `GET /api/v1/schedules?buildingId=...` — List all schedules joined with device & floor info.
   - `POST /api/v1/schedules` — Create schedule (`deviceId`, `name`, `actionState`, `timeOfDay` matching `/^([01]\d|2[0-3]):([0-5]\d)$/`, `daysOfWeek` array `0..6`, `isEnabled`). _ `PATCH /api/v1/schedules/:id` — Update schedule parameters or toggle `isEnabled`. _ `DELETE /api/v1/schedules/:id` — Delete schedule. 6. **Telemetry & Activity Logs** _ `GET /api/v1/telemetry/summary?buildingId=...&hours=24` — Aggregated hourly energy consumption (`energyWh`, `kWh`, `avgWatt`) for dashboard charts. _ `GET /api/v1/telemetry/logs?buildingId=...&limit=30` — Recent `ActivityLog` entries joined with device name and floor number. ## 7. Realtime Socket.IO Events (Server -> Frontend) _ `device:updated` — `{ deviceId, buildingId, floorNumber, state, currentWatt, lastToggledAt, source }` _ `node:status` — `{ nodeId, hardwareUid, buildingId, floorNumber, isOnline, ipAddress, wifiRssi, lastSeenAt }` _ `telemetry:updated` — `{ buildingId, floorNumber, deviceId, currentWatt, totalBuildingWatt }` _ `schedule:triggered` — `{ scheduleId, deviceId, deviceName, actionState, executedAt }` ## 8. Coding Standards & Conventions _ Zero `any` types; enable `strict: true` in `tsconfig.json`. _ Graceful shutdown handler (`SIGINT` / `SIGTERM`) closing HTTP server, Socket.IO, MQTT client (`mqttClient.end()`), and Prisma (`prisma.$disconnect()`).

- Seed script (`prisma/seed.ts`) must use `upsert` so running `yarn prisma db seed` multiple times never creates duplicate records.
