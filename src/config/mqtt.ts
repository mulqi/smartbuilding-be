import { randomUUID } from "node:crypto";
import { DeviceState } from "@prisma/client";
import mqtt, { type MqttClient } from "mqtt";
import { z } from "zod";
import { env } from "./env";
import { handleReportedState } from "../modules/devices/device.service";
import { updateNodeStatus } from "../modules/nodes/node.service";
import { recordTelemetry } from "../modules/telemetry/telemetry.service";
import { emitNodeStatus } from "../realtime/socket";
import { commandTopic, mqttSubscriptions, parseMqttTopic } from "../utils/mqttTopics";
import { AppError } from "../middlewares/errorHandler";

const statePayloadSchema = z.object({
  state: z.enum(["ON", "OFF"]),
  watt: z.number().finite().min(0).optional(),
  source: z.enum(["PHYSICAL_SWITCH", "COMMAND_ACK"]).optional(),
});

const telemetryPayloadSchema = z.object({
  channels: z
    .array(z.object({ ch: z.number().int().min(1).max(32767), watt: z.number().finite().min(0) }))
    .min(1)
    .refine((channels) => new Set(channels.map(({ ch }) => ch)).size === channels.length),
});

const nodeStatusPayloadSchema = z.object({
  online: z.boolean(),
  channels: z.number().int().min(1).max(32).optional(),
  ip: z.string().min(1).max(45).optional(),
  rssi: z.number().int().min(-32768).max(32767).optional(),
});

let client: MqttClient | null = null;
let messageQueue: Promise<void> = Promise.resolve();

export function connectMqtt(): void {
  if (client) return;
  client = mqtt.connect(env.MQTT_BROKER_URL, {
    clientId: env.MQTT_CLIENT_ID,
    reconnectPeriod: 2_000,
    connectTimeout: 10_000,
    clean: true,
    ...(env.MQTT_USERNAME ? { username: env.MQTT_USERNAME } : {}),
    ...(env.MQTT_PASSWORD ? { password: env.MQTT_PASSWORD } : {}),
  });

  client.on("connect", () => {
    client?.subscribe([...mqttSubscriptions], { qos: 1 }, (error) => {
      if (error) {
        console.error("MQTT subscription failed", error);
        return;
      }
      console.info("MQTT subscriptions are active");
    });
  });

  client.on("message", (topic, payload) => {
    messageQueue = messageQueue
      .then(() => processMessage(topic, payload.toString()))
      .catch((error: unknown) => {
        console.error(`MQTT message processing failed for topic ${topic}`, error);
      });
  });

  client.on("error", (error) => {
    console.error("MQTT client error", error);
  });
  client.on("offline", () => {
    console.warn("MQTT client is offline; reconnecting automatically");
  });
  client.on("reconnect", () => {
    console.info("MQTT client reconnecting");
  });
}

export function mqttIsConnected(): boolean {
  return client?.connected ?? false;
}

export async function publishCommand(
  buildingCode: string,
  hardwareUid: string,
  channel: number,
  state: DeviceState,
): Promise<void> {
  const activeClient = client;
  if (!activeClient?.connected) {
    throw new AppError("MQTT broker is not connected", 503, "MQTT_UNAVAILABLE");
  }

  const topic = commandTopic(buildingCode, hardwareUid, channel);
  const payload = JSON.stringify({
    state,
    correlationId: randomUUID(),
    timestamp: new Date().toISOString(),
  });
  await new Promise<void>((resolve, reject) => {
    activeClient.publish(topic, payload, { qos: 1, retain: false }, (error) => {
      if (error) {
        reject(new AppError("Failed to publish MQTT command", 502, "MQTT_PUBLISH_FAILED", error.message));
        return;
      }
      resolve();
    });
  });
}

export async function disconnectMqtt(): Promise<void> {
  const activeClient = client;
  client = null;
  if (!activeClient) return;
  await new Promise<void>((resolve, reject) => {
    activeClient.end(false, {}, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function processMessage(topic: string, rawPayload: string): Promise<void> {
  const parsedTopic = parseMqttTopic(topic);
  if (!parsedTopic) {
    console.warn(`Ignoring MQTT message with unrecognized topic ${topic}`);
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawPayload) as unknown;
  } catch (error: unknown) {
    console.error(`Ignoring invalid JSON in MQTT message on ${topic}`, error);
    return;
  }

  if (parsedTopic.kind === "deviceState") {
    const result = statePayloadSchema.safeParse(payload);
    if (!result.success) {
      console.error(`Ignoring invalid device-state payload on ${topic}`, result.error.issues);
      return;
    }
    const found = await handleReportedState({
      buildingCode: parsedTopic.buildingCode,
      hardwareUid: parsedTopic.hardwareUid,
      channel: parsedTopic.channel,
      state: result.data.state,
      ...(result.data.watt === undefined ? {} : { watt: result.data.watt }),
      physical: result.data.source === "PHYSICAL_SWITCH",
    });
    if (!found) console.warn(`MQTT state references an unknown device on ${topic}`);
    return;
  }

  if (parsedTopic.kind === "telemetry") {
    const result = telemetryPayloadSchema.safeParse(payload);
    if (!result.success) {
      console.error(`Ignoring invalid telemetry payload on ${topic}`, result.error.issues);
      return;
    }
    const found = await recordTelemetry(
      parsedTopic.buildingCode,
      parsedTopic.hardwareUid,
      result.data.channels,
    );
    if (!found) console.warn(`MQTT telemetry references an unknown node on ${topic}`);
    return;
  }

  const result = nodeStatusPayloadSchema.safeParse(payload);
  if (!result.success) {
    console.error(`Ignoring invalid node-status payload on ${topic}`, result.error.issues);
    return;
  }
  const node = await updateNodeStatus({
    buildingCode: parsedTopic.buildingCode,
    hardwareUid: parsedTopic.hardwareUid,
    online: result.data.online,
    ...(result.data.ip === undefined ? {} : { ipAddress: result.data.ip }),
    ...(result.data.rssi === undefined ? {} : { wifiRssi: result.data.rssi }),
    ...(result.data.channels === undefined ? {} : { totalPorts: result.data.channels }),
  });
  if (!node) {
    console.warn(`MQTT status references an unknown node on ${topic}`);
    return;
  }
  emitNodeStatus({
    nodeId: node.id,
    hardwareUid: node.hardwareUid,
    buildingId: node.buildingId,
    floorNumber: node.floorNumber,
    isOnline: node.isOnline,
    ipAddress: node.ipAddress,
    wifiRssi: node.wifiRssi,
    lastSeenAt: node.lastSeenAt,
  });
}
