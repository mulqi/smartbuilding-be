import { Router } from "express";
import { validateRequest } from "../../middlewares/validate";
import { createNode, deleteNode, getNodes } from "./node.controller";
import {
  createNodeBodySchema,
  listNodesQuerySchema,
  nodeIdParamsSchema,
} from "./node.schema";

export const nodeRoutes = Router();

nodeRoutes.get("/", validateRequest({ query: listNodesQuerySchema }), getNodes);
nodeRoutes.post("/", validateRequest({ body: createNodeBodySchema }), createNode);
nodeRoutes.delete("/:id", validateRequest({ params: nodeIdParamsSchema }), deleteNode);
