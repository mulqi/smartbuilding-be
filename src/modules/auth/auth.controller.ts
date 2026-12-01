import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { getValidated } from "../../middlewares/validate";
import { sendSuccess } from "../../utils/apiResponse";
import { loginBodySchema, resetPasswordBodySchema } from "./auth.schema";
import {
  authenticateCredentials,
  getUserProfile,
  recordLogout,
  resetPasswordWithRecoveryPin,
} from "./auth.service";

export async function login(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof loginBodySchema.parse>>(response, "body");
  sendSuccess(response, await authenticateCredentials(input.username, input.password));
}

export async function resetPassword(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof resetPasswordBodySchema.parse>>(response, "body");
  await resetPasswordWithRecoveryPin(input);
  sendSuccess(response, { passwordReset: true });
}

export async function getMe(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  sendSuccess(response, await getUserProfile(user.id));
}

export async function logout(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const userAgent = request.get("user-agent");
  await recordLogout({
    user,
    ...(request.ip === undefined ? {} : { ipAddress: request.ip }),
    ...(userAgent === undefined ? {} : { userAgent }),
  });
  sendSuccess(response, { loggedOut: true });
}
