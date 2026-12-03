import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import {
  createNodeBodySchema,
  listNodesQuerySchema,
  nodeIdParamsSchema,
  updateNodeBodySchema,
} from "./node.schema";
import { listNodes, registerNode, removeNode, updateNode } from "./node.service";

export async function getNodes(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof listNodesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listNodes(query, getAuthenticatedUser(request)));
}

export async function createNode(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createNodeBodySchema.parse>>(response, "body");
  sendSuccess(response, await registerNode(input, getAuthenticatedUser(request)), 201);
}

export async function patchNode(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof nodeIdParamsSchema.parse>>(response, "params");
  const input = getValidated<ReturnType<typeof updateNodeBodySchema.parse>>(response, "body");
  sendSuccess(response, await updateNode(params.id, input, getAuthenticatedUser(request)));
}

export async function deleteNode(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof nodeIdParamsSchema.parse>>(response, "params");
  await removeNode(params.id, getAuthenticatedUser(request));
  sendSuccess(response, { id: params.id });
}
