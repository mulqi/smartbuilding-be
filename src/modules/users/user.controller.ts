import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { getValidated } from "../../middlewares/validate";
import { sendSuccess } from "../../utils/apiResponse";
import {
  changePasswordBodySchema,
  createUserBodySchema,
  setRecoveryPinBodySchema,
  updateProfileBodySchema,
  updateUserBodySchema,
  verifyPasswordBodySchema,
  userIdParamsSchema,
} from "./user.schema";
import {
  changeOwnPassword,
  createUser,
  deleteUser,
  listUsers,
  setOwnRecoveryPin,
  updateOwnProfile,
  updateUser,
  verifyOwnPassword,
} from "./user.service";

export async function getUsers(request: Request, response: Response): Promise<void> {
  sendSuccess(response, await listUsers(getAuthenticatedUser(request)));
}

export async function postUser(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createUserBodySchema.parse>>(response, "body");
  sendSuccess(response, await createUser(input, getAuthenticatedUser(request)), 201);
}

export async function patchOwnProfile(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof updateProfileBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateOwnProfile(user.id, input));
}

export async function patchOwnPassword(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof changePasswordBodySchema.parse>>(response, "body");
  await changeOwnPassword(
    user.id,
    input.currentPassword,
    input.newPassword,
    input.confirmPassword,
  );
  sendSuccess(response, { passwordUpdated: true });
}

export async function postVerifyOwnPassword(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof verifyPasswordBodySchema.parse>>(response, "body");
  sendSuccess(response, {
    valid: await verifyOwnPassword(user.id, input.currentPassword),
  });
}

export async function postOwnRecoveryPin(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof setRecoveryPinBodySchema.parse>>(
    response,
    "body",
  );
  await setOwnRecoveryPin(user.id, input.currentPassword, input.recoveryPin);
  sendSuccess(response, { recoveryPinUpdated: true });
}

export async function patchUser(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof userIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateUserBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateUser(params.id, input, getAuthenticatedUser(request)));
}

export async function removeUser(request: Request, response: Response): Promise<void> {
  const actor = getAuthenticatedUser(request);
  const params = getValidated<ReturnType<typeof userIdParamsSchema.parse>>(response, "params");
  await deleteUser(params.id, actor);
  sendSuccess(response, { id: params.id });
}
