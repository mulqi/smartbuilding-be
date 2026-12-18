import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import { Role } from "@prisma/client";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/prisma";
import { deleteBuilding } from "../src/modules/buildings/building.service";
import { initializeSocket } from "../src/realtime/socket";

test("authenticated upload, scoped download and realtime invalidation", {
  skip: process.env.NODE_ENV !== "test",
  timeout: 15000,
}, async (t) => {
  const server = createServer(app);
  const io = initializeSocket(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const code = randomUUID().slice(0, 8);
  const { id } = await prisma.building.create({ data: { code, name: code, floors: ["A"] } });
  const users: string[] = [];
  t.after(async () => {
    await io.close();
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await deleteBuilding(id);
    await prisma.$disconnect();
  });
  async function token(role: Role) {
    const user = await prisma.user.create({
      data: {
        username: code + users.length, name: code, role, passwordHash: "disabled",
        buildingId: role === Role.SUPER_ADMIN ? null : id,
      },
    });
    users.push(user.id);
    return jwt.sign({}, env.JWT_SECRET, {
      audience: "smartbuilding-api", issuer: "smartbuilding-be", subject: user.id, expiresIn: 60,
    });
  }
  const operator = await token(Role.OPERATOR);
  const admin = await token(Role.BUILDING_ADMIN);
  const garda = await token(Role.SUPER_ADMIN);
  async function connect(bearer: string) {
    const socket = new WebSocket(origin.replace("http:", "ws:") + "/socket.io/?EIO=4&transport=websocket");
    const message = () => new Promise<string>((resolve) => {
      socket.addEventListener("message", (event) => resolve(String(event.data)), { once: true });
    });
    assert.match(await message(), /^0/);
    socket.send("40" + JSON.stringify({ token: bearer }));
    assert.match(await message(), /^40/);
    return { socket, message };
  }
  const { socket, message } = await connect(operator);
  const path = "/buildings/" + id;
  const request = (url: string, bearer: string, body?: unknown, method = "PATCH") => fetch(origin + "/api/v1" + url, {
    headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" },
    ...(body ? { method, body: JSON.stringify(body) } : {}),
  });
  const data = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
  const body = { floors: ["Lobby"], photos: [{ floor: "Lobby", data, filename: "lobby.webp" }] };
  assert.equal((await request(path, operator, body)).status, 403);
  assert.equal((await request(path + "other", admin, body)).status, 404);
  const event = message();
  assert.equal((await request(path, admin, body)).status, 200);
  const [type, payload] = JSON.parse((await event).slice(2));
  assert.equal(type, "building:updated");
  assert.deepEqual(payload.building.floors, ["Lobby"]);
  socket.close();
  const list = await request(path + "/photos", garda);
  const url = (await list.json()).data.Lobby;
  assert.equal((await request(url, "")).status, 401);
  const file = await request(url, operator);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/webp");
  assert.match(file.headers.get("cache-control") ?? "", /private/);
  assert.equal(Buffer.from(await file.arrayBuffer()).toString("base64"), data.split(",")[1]);
  assert.equal((await request(path, garda, body)).status, 200);
  assert.equal((await request(url, admin)).status, 404);

  await request(path, garda, { floors: ["Lobby", "Office"] });
  const removal = { floors: ["Office"], removedFloors: ["Lobby"] };
  assert.equal((await request(path, operator, removal)).status, 403);
  assert.equal((await request(path + "other", admin, removal)).status, 404);
  assert.equal((await request(path, admin, { removedFloors: ["Lobby"] })).status, 400);
  assert.equal((await request(path, admin, { ...removal, moveToFloor: "Office" })).status, 403);
  const listener = await connect(garda);
  const updated = listener.message();
  assert.equal((await request(path, admin, removal, "PUT")).status, 200);
  const [eventName, change] = JSON.parse((await updated).slice(2));
  assert.equal(eventName, "building:updated");
  assert.equal(change.buildingId, id);
  assert.deepEqual(change.building.floors, ["Office"]);
  assert.deepEqual((await (await request(path + "/photos", garda)).json()).data, {});
  listener.socket.close();
});
