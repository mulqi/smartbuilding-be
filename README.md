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

Set `DATABASE_URL` to your PostgreSQL database. Configure `MQTT_BROKER_URL` and, if required by your broker, `MQTT_USERNAME` and `MQTT_PASSWORD`. Set `JWT_SECRET` to a random value of at least 32 characters. Set unique, strong `SEED_ADMIN_PASSWORD` and `SEED_OPERATOR_PASSWORD` values in `.env`; do not commit `.env` or reuse example passwords. Adjust `PORT` and `CORS_ORIGIN` if your local setup requires different values.

Apply the Prisma migrations, seed the sample building and user accounts, and start the development server:

```sh
yarn prisma migrate dev
yarn prisma db seed
yarn dev
```

The seed creates an administrator account (`admin@gardavolt.id`) and an operator account (`operator@gardavolt.id`) using the password values configured in `.env`.

The API is available under `/api/v1`. Except for `GET /api/v1/health` and `POST /api/v1/auth/login`, routes require a JWT bearer token. Administrators can manage users and provision buildings, nodes, and devices. Operators can use the regular building, device, schedule, and telemetry APIs. Login is limited to 10 requests per 15 minutes per IP, the API to 300 requests per 15 minutes, and device commands to 60 requests per minute.

Interactive API documentation is available at [http://localhost:4000/api/docs](http://localhost:4000/api/docs), with the raw OpenAPI specification at [http://localhost:4000/api/docs.json](http://localhost:4000/api/docs.json).

## Scripts

| Command | Description |
| --- | --- |
| `yarn dev` | Run the development server with automatic reload |
| `yarn build` | Generate the Prisma client and compile TypeScript |
| `yarn start` | Run the compiled server |
| `yarn prisma db seed` | Seed sample building, device, and user data |
