import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { getValidated } from "../../middlewares/validate";
import { sendSuccess } from "../../utils/apiResponse";
import {
  changePasswordBodySchema,
  createUserBodySchema,
  updateProfileBodySchema,
  updateUserBodySchema,
  userIdParamsSchema,
} from "./user.schema";
import {
  changeOwnPassword,
  createUser,
  deleteUser,
  listUsers,
  updateOwnProfile,
  updateUser,
} from "./user.service";

export async function getUsers(_request: Request, response: Response): Promise<void> {
  sendSuccess(response, await listUsers());
}

export async function postUser(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createUserBodySchema.parse>>(response, "body");
  sendSuccess(response, await createUser(input), 201);
}

export async function patchOwnProfile(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof updateProfileBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateOwnProfile(user.id, input));
}

export async function patchOwnPassword(request: Request, response: Response): Promise<void> {
  const user = getAuthenticatedUser(request);
  const input = getValidated<ReturnType<typeof changePasswordBodySchema.parse>>(response, "body");
  await changeOwnPassword(user.id, input.currentPassword, input.newPassword);
  sendSuccess(response, { passwordUpdated: true });
}

export async function patchUser(_request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof userIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateUserBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateUser(params.id, input));
}

export async function removeUser(request: Request, response: Response): Promise<void> {
  const actor = getAuthenticatedUser(request);
  const params = getValidated<ReturnType<typeof userIdParamsSchema.parse>>(response, "params");
  await deleteUser(params.id, actor.id);
  sendSuccess(response, { id: params.id });
}
