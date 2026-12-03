import { z } from "zod";

export const nodeIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const listNodesQuerySchema = z.object({
  buildingId: z.string().min(1).optional(),
  buildingCode: z.string().trim().min(1).max(32).optional(),
});

export const createNodeBodySchema = z.object({
  buildingId: z.string().min(1),
  hardwareUid: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9._:-]+$/),
  name: z.string().trim().min(1).max(100),
  floorNumber: z.number().int().min(0).max(32767),
  totalPorts: z.number().int().min(1).max(32).default(4),
});

export const updateNodeBodySchema = z.object({
  totalPorts: z.number().int().min(1).max(32).optional(),
  floorNumber: z.number().int().min(0).max(32767).optional(),
}).refine((input) => Object.keys(input).length > 0, "Provide at least one node field");
