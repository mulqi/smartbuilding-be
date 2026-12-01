import type { Request, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import {
  createNodeBodySchema,
  listNodesQuerySchema,
  nodeIdParamsSchema,
} from "./node.schema";
import { listNodes, registerNode, removeNode } from "./node.service";

export async function getNodes(request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof listNodesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listNodes(query.buildingId, getAuthenticatedUser(request)));
}

export async function createNode(request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createNodeBodySchema.parse>>(response, "body");
  sendSuccess(response, await registerNode(input, getAuthenticatedUser(request)), 201);
}

export async function deleteNode(request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof nodeIdParamsSchema.parse>>(response, "params");
  await removeNode(params.id, getAuthenticatedUser(request));
  sendSuccess(response, { id: params.id });
}
