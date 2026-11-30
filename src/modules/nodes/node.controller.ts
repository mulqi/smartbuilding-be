import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import { getValidated } from "../../middlewares/validate";
import {
  createNodeBodySchema,
  listNodesQuerySchema,
  nodeIdParamsSchema,
} from "./node.schema";
import { listNodes, registerNode, removeNode } from "./node.service";

export async function getNodes(_request: Request, response: Response): Promise<void> {
  const query = getValidated<ReturnType<typeof listNodesQuerySchema.parse>>(response, "query");
  sendSuccess(response, await listNodes(query.buildingId));
}

export async function createNode(_request: Request, response: Response): Promise<void> {
  const input = getValidated<ReturnType<typeof createNodeBodySchema.parse>>(response, "body");
  sendSuccess(response, await registerNode(input), 201);
}

export async function deleteNode(_request: Request, response: Response): Promise<void> {
  const params = getValidated<ReturnType<typeof nodeIdParamsSchema.parse>>(response, "params");
  await removeNode(params.id);
  sendSuccess(response, { id: params.id });
}
