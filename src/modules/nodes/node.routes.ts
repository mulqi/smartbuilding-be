import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validate";
import { createNode, deleteNode, getNodes } from "./node.controller";
import {
  createNodeBodySchema,
  listNodesQuerySchema,
  nodeIdParamsSchema,
} from "./node.schema";

export const nodeRoutes = Router();

nodeRoutes.use(authenticate);
nodeRoutes.get("/", validateRequest({ query: listNodesQuerySchema }), getNodes);
nodeRoutes.post(
  "/",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ body: createNodeBodySchema }),
  createNode,
);
nodeRoutes.delete(
  "/:id",
  requireRole(Role.SUPER_ADMIN, Role.BUILDING_ADMIN),
  validateRequest({ params: nodeIdParamsSchema }),
  deleteNode,
);
