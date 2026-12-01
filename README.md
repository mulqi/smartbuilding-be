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

Set `DATABASE_URL` to your PostgreSQL database. Configure `MQTT_BROKER_URL` and, if required by your broker, `MQTT_USERNAME` and `MQTT_PASSWORD`. Set `JWT_SECRET` to a random value of at least 32 characters. Set unique, strong values for `SEED_ADMIN_PASSWORD`, `SEED_BUILDING_ADMIN_PASSWORD`, and `SEED_OPERATOR_PASSWORD` in `.env`. Do not commit `.env` or reuse example passwords. Adjust `PORT` and `CORS_ORIGIN` if your local setup requires different values.

Apply the Prisma migrations, seed the sample building and user accounts, and start the development server:

```sh
yarn prisma migrate dev
yarn prisma db seed
yarn dev
```

The seed creates a `GARDA-HQ` building and three accounts: `admin` is a `SUPER_ADMIN` with no building assignment, `admin_hq` is a `BUILDING_ADMIN`, and `operator_hq` is an `OPERATOR`. Their passwords come from the corresponding variables configured in `.env`. The three sample controller nodes are seeded online.

The API is available under `/api/v1`. Except for `GET /api/v1/health`, `POST /api/v1/auth/login`, and `POST /api/v1/auth/reset-password`, routes require a JWT bearer token. Login uses a username. Users can set a six-digit Recovery PIN after confirming their current password, then reset their password with that PIN. Self-service password changes require the current password and matching new-password confirmation. Administrators can set a user's password through user management.

`SUPER_ADMIN` can manage all buildings and users. `BUILDING_ADMIN` is restricted to their assigned building, can provision its nodes and devices, and can manage its operator accounts. `OPERATOR` can read assigned-building resources, toggle devices, and manage schedules. Login allows 3 failed attempts per 2 minutes per IP, the API allows 300 requests per 15 minutes, and device commands allow 60 requests per minute.

Device toggles persist the requested state before attempting MQTT publication. A zero-watt device or offline controller does not block the state update; the response reports whether the command was published.

Socket.IO events are delivered only to users assigned to the event's building, while `SUPER_ADMIN` users receive events from all buildings. Admin role or building changes disconnect that user's active sockets so updated access takes effect immediately.

Interactive API documentation is available at [http://localhost:4000/api/docs](http://localhost:4000/api/docs), with the raw OpenAPI specification at [http://localhost:4000/api/docs.json](http://localhost:4000/api/docs.json).

## Scripts

| Command | Description |
| --- | --- |
| `yarn dev` | Run the development server with automatic reload |
| `yarn build` | Generate the Prisma client and compile TypeScript |
| `yarn start` | Run the compiled server |
| `yarn prisma db seed` | Seed sample building, device, and user data |
