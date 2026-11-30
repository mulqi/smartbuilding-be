const topicNamespace = "gardavolt";

export type ParsedMqttTopic =
  | {
      kind: "deviceState";
      buildingCode: string;
      hardwareUid: string;
      channel: number;
    }
  | {
      kind: "telemetry" | "status";
      buildingCode: string;
      hardwareUid: string;
    };

export const mqttSubscriptions = [
  "gardavolt/+/+/+/state",
  "gardavolt/+/+/telemetry",
  "gardavolt/+/+/status",
] as const;

export function commandTopic(buildingCode: string, hardwareUid: string, channel: number): string {
  return `${topicNamespace}/${buildingCode}/${hardwareUid}/ch${channel}/command`;
}

export function parseMqttTopic(topic: string): ParsedMqttTopic | null {
  const segments = topic.split("/");
  if (segments[0] !== topicNamespace) return null;

  const buildingCode = segments[1];
  const hardwareUid = segments[2];
  if (!buildingCode || !hardwareUid) return null;

  if (segments.length === 4 && segments[3] === "telemetry") {
    return { kind: "telemetry", buildingCode, hardwareUid };
  }
  if (segments.length === 4 && segments[3] === "status") {
    return { kind: "status", buildingCode, hardwareUid };
  }
  if (segments.length === 5 && segments[4] === "state") {
    const channelSegment = segments[3];
    const match = channelSegment?.match(/^ch([1-9]\d*)$/);
    const channelText = match?.[1];
    const channel = channelText ? Number(channelText) : Number.NaN;
    if (Number.isSafeInteger(channel) && channel <= 32767) {
      return { kind: "deviceState", buildingCode, hardwareUid, channel };
    }
  }
  return null;
}
