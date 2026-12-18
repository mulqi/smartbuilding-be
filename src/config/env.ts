import "dotenv/config";
import { z } from "zod";

const environmentSchema = z.object({
  DATABASE_URL: z.string().url(),
  PHOTO_STORAGE_DIR: z.string().trim().min(1).default("storage/photos"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MQTT_BROKER_URL: z.string().url().default("mqtt://localhost:1883"),
  MQTT_CLIENT_ID: z.string().min(1).default("smartbuilding-be"),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d{0,5}[smhd]$/).default("7d"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  throw new Error(`Invalid environment configuration: ${z.prettifyError(result.error)}`);
}

export const env = {
  ...result.data,
  CORS_ORIGINS: result.data.CORS_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean),
};
