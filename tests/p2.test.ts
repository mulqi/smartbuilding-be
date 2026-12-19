import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import mqtt from "mqtt";
import jwt from "jsonwebtoken";
import { app } from "../src/app";
import { prisma } from "../src/config/prisma";
import { env } from "../src/config/env";
import { connectMqtt, disconnectMqtt, mqttIsConnected } from "../src/config/mqtt";
import { initializeSocket } from "../src/realtime/socket";
import { expireCommands } from "../src/modules/devices/device.service";
import { COMMAND_TIMEOUT_MS } from "../src/modules/devices/device.dto";
import { historySlots, meterEvent, aggregate } from "../src/modules/telemetry/meter";
import { hourStart } from "../src/modules/telemetry/energy";

const sample = {
  sampledAt: new Date(123456), watts: 0, voltage: 220, current: 0, frequency: 50,
  powerFactor: 0, stale: false, overPowerAlarm: false,
};

test("meter distinguishes zero, missing, stale and partial coverage", () => {
  const now = +sample.sampledAt;
  const valid = meterEvent("B", "N", sample, true, now);
  assert.equal(valid.powerAvailable, true);
  assert.equal(valid.watts, 0);
  assert.equal(valid.partial, false);
  const stale = meterEvent("B", "N", sample, true, now + 10001);
  assert.equal(stale.stale, true);
  assert.equal(stale.powerAvailable, false);
  assert.equal(stale.watts, null);
  assert.equal(stale.sampledAt, valid.sampledAt);
  const partial = aggregate([sample, { ...sample, watts: null }], 2);
  assert.equal(partial.watts, 0);
  assert.equal(partial.partial, true);
  assert.equal(aggregate([sample, { ...sample, watts: 32 }], 2).watts, 32);
  assert.equal(aggregate([], 2).watts, null);
  const slots = historySlots([sample], 1, 90, now);
  assert.equal(slots.length, 90);
  assert.equal(slots.at(-2)?.timestamp, null);
  assert.equal(slots.at(-2)?.watts, null);
  assert.equal(slots.at(-1)?.timestamp, now);
  assert.equal(slots.at(-1)?.watts, 0);
  assert.equal(hourStart(Date.parse("2026-01-01T01:43Z"), "Asia/Kolkata"), Date.parse("2026-01-01T01:30Z"));
});

// Run with a disposable migrated DB and dedicated local MQTT broker.
test("P2 HTTP + MQTT + Socket.IO reconciliation", {
  skip: process.env.NODE_ENV !== "test" || process.env.TEST_MQTT !== "1", timeout: 20000,
}, async (t) => {
  const server = createServer(app);
  const io = initializeSocket(server);
  t.after(async () => { await io.close(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const code = randomUUID().slice(0, 8);
  const { id: buildingId } = await prisma.building.create({ data: { code, name: code } });
  const user = await prisma.user.create({ data: {
    username: code, name: code, passwordHash: "disabled", buildingId, role: "OPERATOR",
  } });
  const token = jwt.sign({}, env.JWT_SECRET, {
    audience: "smartbuilding-api", issuer: "smartbuilding-be", subject: user.id, expiresIn: 60,
  });
  const socket = new WebSocket(origin.replace("http:", "ws:") + "/socket.io/?EIO=4&transport=websocket");
  const fw = mqtt.connect(env.MQTT_BROKER_URL);
  const watch = setInterval(() => void expireCommands(), 250);
  t.after(async () => {
    clearInterval(watch);
    socket.close();
    await fw.endAsync(true);
    await disconnectMqtt();
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.building.delete({ where: { id: buildingId } });
    await prisma.$disconnect();
  });
  const events: [string, Record<string, unknown>][] = [];
  let ready = false;
  socket.onmessage = ({ data }) => {
    if (data.startsWith("0")) socket.send("40" + JSON.stringify({ token }));
    if (data.startsWith("40")) ready = true;
    if (data.startsWith("42")) events.push(JSON.parse(data.slice(2)));
  };
  const wait = async (check: () => unknown, limit = 2500) => {
    const end = Date.now() + limit;
    while (!check()) {
      assert.ok(Date.now() < end, "Timed out waiting for " + check);
      await delay(20);
    }
  };
  const last = (name: string) => events.filter(([type]) => type === name).at(-1)?.[1];
  const request = async (url: string, state?: string) => {
    const response = await fetch(origin + "/api/v1" + url, {
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      ...(state ? { method: "PATCH", body: JSON.stringify({ state }) } : {}),
    });
    assert.equal(response.status, 200, url);
    return (await response.json()).data;
  };
  const base = "gardavolt/" + code + "/" + code;
  const publish = (topic: string, payload: object) => fw.publishAsync(base + topic, JSON.stringify(payload), { qos: 1 });
  const node = await prisma.controllerNode.create({
    data: { hardwareUid: code, buildingId, name: code, floorNumber: 1, totalPorts: 13 },
  });
  const { id } = await prisma.device.create({
    data: { buildingId, nodeId: node.id, channel: 13, name: code, floorNumber: 1, roomZone: code },
  });
  connectMqtt();
  await fw.subscribeAsync(base + "/ch13/command");
  await wait(() => ready && mqttIsConnected());
  await delay(100);
  await publish("/status", { online: true, channels: 4 });
  await wait(() => last("node:status"));
  assert.equal(last("node:status")?.totalPorts, 13);
  const overview = () => request("/buildings/" + buildingId + "/overview");
  const getDevice = async () => (await request("/devices?buildingId=" + buildingId))[0];
  const initial = await overview();
  assert.equal(initial.summary.totalCurrentWatts, null);
  assert.equal(initial.summary.powerAvailable, false);
  assert.equal(initial.devices[0].commandStatus, "idle");
  assert.equal(initial.devices[0].reportedState, null);
  for (const device of [initial.devices[0], await getDevice()]) {
    assert.equal(device.currentWatt, null);
    assert.equal(device.learnedWatt, null);
    assert.equal(device.wattAt, null);
    assert.equal(device.wattSource, "none");
    assert.equal(device.wattAvailable, false);
  }
  const history = "/telemetry/history?buildingId=" + buildingId;
  const empty = await request(history + "&range=15m");
  assert.equal(empty.length, 90);
  for (const slot of empty) {
    for (const key of ["timestamp", "recordedAt", "watts", "powerW", "current", "currentA",
      "voltage", "voltageV", "frequency", "frequencyHz", "powerFactor"]) {
      assert.equal(slot[key], null, key);
    }
  }
  const toggle = "/devices/" + id + "/toggle";
  const incoming = new Promise<Buffer>((resolve) => fw.once("message", (_, payload) => resolve(payload)));
  const pending = await request(toggle, "ON");
  assert.equal(pending.commandStatus, "pending");
  assert.equal(pending.deviceId, id);
  assert.equal(pending.id, pending.deviceId);
  assert.equal(pending.state, "ON");
  assert.equal(pending.commandPublished, true);
  assert.equal(pending.ok, false);
  assert.equal(pending.targetState, true);
  assert.equal(pending.reportedState, null);
  assert.equal(JSON.parse((await incoming).toString()).correlationId, pending.correlationId);
  const ack = (correlationId: string, state = "ON") => publish("/ch13/state", {
    correlationId, state, source: "COMMAND_ACK", timestamp: new Date().toISOString(),
  });
  await ack(randomUUID());
  await delay(120);
  assert.equal((await getDevice()).commandStatus, "pending");
  await ack(pending.correlationId);
  await wait(() => last("device:updated")?.commandStatus === "acked");
  const reported = await getDevice();
  assert.equal(reported.reportedState, true);
  assert.equal(reported.reportSource, "mqtt");
  assert.equal(reported.correlationId, pending.correlationId);
  const reading = { powerW: 0, energyWh: 100, currentA: 0, frequencyHz: 50, voltageV: 230, powerFactor: 0,
    timestamp: new Date().toISOString(), overPowerAlarm: true };
  await publish("/telemetry", reading);
  await wait(() => last("meter:updated")?.powerAvailable === true);
  assert.deepEqual(last("meter:updated")?.alarms, ["OVER_POWER"]);
  const view = await overview();
  assert.equal(view.summary.totalCurrentWatts, 0);
  assert.deepEqual(view.floors, ["Floor 1", "Floor 2", "Floor 3"]);
  const [registered] = await request("/nodes?buildingId=" + buildingId);
  assert.equal(registered.totalPorts, 13);
  assert.deepEqual(registered.meter, view.meters[0]);
  assert.equal(view.meters[0].sampledAt, reading.timestamp);
  assert.equal(view.devices[0].wattAt, reading.timestamp);
  assert.equal(view.devices[0].wattSource, "measured");
  assert.equal((await getDevice()).wattAt, reading.timestamp);
  assert.equal(view.devices[0].currentWatt, 0);
  const short = await request(history + "&range=15m&nodeId=" + node.id);
  assert.equal(short.length, 90);
  const point = short.find((s: { timestamp: number | null }) => s.timestamp === Date.parse(reading.timestamp));
  assert.equal(point.recordedAt, reading.timestamp);
  assert.equal(point.watts, 0);
  assert.equal(point.powerW, point.watts);
  assert.equal(point.currentA, point.current);
  assert.equal(point.voltageV, point.voltage);
  assert.equal(point.frequencyHz, point.frequency);
  assert.equal(short[0].watts, null);
  assert.equal((await request(history + "&range=1h")).length, 360);
  await publish("/telemetry", { ...reading, timestamp: new Date().toISOString(),
    powerW: null, energyWh: 101, overPowerAlarm: false });
  await wait(() => last("meter:updated")?.powerAvailable === false);
  assert.deepEqual(last("meter:updated")?.alarms, []);
  assert.equal(last("meter:updated")?.partial, true);
  assert.equal((await getDevice()).currentWatt, null);
  const summary = await request("/telemetry/summary?buildingId=" + buildingId + "&hours=168");
  assert.equal(summary.length, 168);
  assert.equal(summary[0].energyWh, null);
  assert.equal(summary.reduce((a: number, b: { energyWh: number | null }) => a + (b.energyWh ?? 0), 0), 1);
  const second = await request(toggle, "OFF");
  await wait(() => last("device:updated")?.commandStatus === "timeout", COMMAND_TIMEOUT_MS + 1500);
  assert.ok(Date.now() - Date.parse(second.lastCommandAt) >= COMMAND_TIMEOUT_MS);
  assert.equal(last("device:updated")?.correlationId, second.correlationId);
  await ack(second.correlationId, "OFF");
  await delay(120);
  const timedOut = await getDevice();
  assert.equal(timedOut.commandStatus, "timeout");
  assert.equal(timedOut.reportedState, true);
  assert.equal(timedOut.targetState, false);
  assert.equal(timedOut.lastReportedAt, reported.lastReportedAt);
  await publish("/status", { online: false });
  await wait(() => last("meter:updated")?.stale === true);
  const offline = await overview();
  assert.equal(offline.summary.powerAvailable, false);
  assert.equal(offline.summary.stale, true);
  assert.equal(offline.nodes[0].totalPorts, 13);
  await publish("/status", { online: true, channels: 13 });
  await wait(() => last("node:status")?.isOnline === true);
  await disconnectMqtt();
  assert.equal((await request(toggle, "OFF")).commandStatus, "failed");
});
