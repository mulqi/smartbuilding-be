import { z } from "zod";
import { strongPasswordSchema, usernameSchema } from "../users/user.schema";

export const loginBodySchema = z.object({
  username: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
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
