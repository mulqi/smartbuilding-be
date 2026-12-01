import { z } from "zod";
import { strongPasswordSchema, usernameSchema } from "../users/user.schema";

export const loginBodySchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(1)
    .max(72)
    .refine((password) => Buffer.byteLength(password, "utf8") <= 72),
});

export const resetPasswordBodySchema = z
  .object({
    username: usernameSchema,
    recoveryPin: z.string().regex(/^\d{6}$/),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((input) => input.newPassword === input.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });
