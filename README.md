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

Set `DATABASE_URL` to your PostgreSQL database. Configure `MQTT_BROKER_URL` and, if required by your broker, `MQTT_USERNAME` and `MQTT_PASSWORD`. Adjust `PORT` and `CORS_ORIGIN` if your local setup requires different values.

Apply the Prisma migrations, seed sample building data, and start the development server:

```sh
yarn prisma migrate dev
yarn prisma db seed
yarn dev
```

The API is available under `/api/v1`. Interactive API documentation is available at [http://localhost:4000/api/docs](http://localhost:4000/api/docs), with the raw OpenAPI specification at [http://localhost:4000/api/docs.json](http://localhost:4000/api/docs.json).

## Scripts

| Command | Description |
| --- | --- |
| `yarn dev` | Run the development server with automatic reload |
| `yarn build` | Generate the Prisma client and compile TypeScript |
| `yarn start` | Run the compiled server |
