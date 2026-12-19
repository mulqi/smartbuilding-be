import { z } from "zod";

export const nodeIdParamsSchema = z.object({
	id: z.string().min(1),
});

export const listNodesQuerySchema = z.object({
	buildingId: z.string().min(1).optional(),
	buildingCode: z.string().trim().min(1).max(32).optional(),
});

export const createNodeBodySchema = z
	.object({
		buildingId: z.string().min(1),
		hardwareUid: z
			.string()
			.trim()
			.min(1)
			.max(64)
			.regex(/^[A-Za-z0-9._:-]+$/),
		name: z.string().trim().min(1).max(100),
		floor: z.string().trim().min(1).max(100).optional(),
		floorNumber: z.number().int().min(-50).max(32767).optional(),
		totalPorts: z.number().int().min(1).max(32).default(16),
	})
	.refine(
		(input) => input.floor !== undefined || input.floorNumber !== undefined,
		{
			message: "Provide either floor or floorNumber",
			path: ["floor"],
		},
	);

export const updateNodeBodySchema = z
	.object({
		totalPorts: z.number().int().min(1).max(32).optional(),
		floor: z.string().trim().min(1).max(100).optional(),
		floorNumber: z.number().int().min(-50).max(32767).optional(),
	})
	.refine(
		(input) => Object.keys(input).length > 0,
		"Provide at least one node field",
	);
