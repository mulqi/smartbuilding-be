import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform((email) => email.toLowerCase());

export const strongPasswordSchema = z
  .string()
  .min(8)
  .max(72)
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[0-9]/, "Password must include a number")
  .refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
    message: "Password must not exceed 72 UTF-8 bytes",
  });

const userIdParamsSchema = z.object({ id: z.string().min(1) });

export const updateProfileBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    email: emailSchema.optional(),
  })
  .refine((input) => Object.keys(input).length > 0, "Provide at least one profile field");

export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: strongPasswordSchema,
});

export const createUserBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: strongPasswordSchema,
  role: z.enum(["SUPER_ADMIN", "BUILDING_ADMIN", "OPERATOR"]).default("OPERATOR"),
  buildingId: z.string().min(1).nullable().optional(),
});

export const updateUserBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    email: emailSchema.optional(),
    role: z.enum(["SUPER_ADMIN", "BUILDING_ADMIN", "OPERATOR"]).optional(),
    isActive: z.boolean().optional(),
    buildingId: z.string().min(1).nullable().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, "Provide at least one user field");

export { userIdParamsSchema };
