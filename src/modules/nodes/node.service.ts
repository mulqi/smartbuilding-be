import { prisma } from "../../config/prisma";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import type { AuthenticatedUser } from "../auth/auth.service";

function resolveFloor(
	floor?: string,
	floorNumber?: number,
): { floor: string; floorNumber: number } {
	if (floorNumber !== undefined) {
		return {
			floor:
				floor?.trim() ||
				(floorNumber === 0 ? "Ground" : `Floor ${floorNumber}`),
			floorNumber,
		};
	}

	const label = floor?.trim() || "Floor 1";
	const lower = label.toLowerCase();

	const basementMatch = lower.match(/(?:basement|b)\s*(\d+)/);
	if (basementMatch) {
		return { floor: label, floorNumber: -Number(basementMatch[1]) };
	}

	if (
		lower === "lobby" ||
		lower === "ground" ||
		lower === "gf" ||
		lower === "dasar"
	) {
		return { floor: label, floorNumber: 0 };
	}

	const numMatch = label.match(/(\d+)/);
	if (numMatch) {
		const parsed = Number(numMatch[1]);
		if (Number.isSafeInteger(parsed) && parsed <= 32767) {
			return { floor: label, floorNumber: parsed };
		}
	}

	return { floor: label, floorNumber: 1 };
}

export async function listNodes(
	filters: {
		buildingId?: string | undefined;
		buildingCode?: string | undefined;
	},
	user: AuthenticatedUser,
) {
	const nodes = await prisma.controllerNode.findMany({
		where: {
			...(filters.buildingId ? { buildingId: filters.buildingId } : {}),
			...(filters.buildingCode
				? { building: { code: filters.buildingCode } }
				: {}),
			...getBuildingScope(user),
		},
		orderBy: [{ floorNumber: "asc" }, { name: "asc" }],
		include: { _count: { select: { devices: true } } },
	});
	return nodes.map((node) => ({
		...node,
		online: node.isOnline,
		ip: node.ipAddress,
		rssi: node.wifiRssi,
		lastSeen: node.lastSeenAt,
	}));
}

export async function registerNode(
	input: {
		buildingId: string;
		hardwareUid: string;
		name: string;
		floor?: string | undefined;
		floorNumber?: number | undefined;
		totalPorts: number;
	},
	user: AuthenticatedUser,
) {
	assertBuildingAccess(user, input.buildingId);
	const building = await prisma.building.findUnique({
		where: { id: input.buildingId },
	});
	if (!building)
		throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");

	const resolved = resolveFloor(input.floor, input.floorNumber);

	return prisma.controllerNode.create({
		data: {
			buildingId: input.buildingId,
			hardwareUid: input.hardwareUid,
			name: input.name,
			floor: resolved.floor,
			floorNumber: resolved.floorNumber,
			totalPorts: input.totalPorts,
		},
	});
}

export async function updateNode(
	id: string,
	input: {
		totalPorts?: number | undefined;
		floor?: string | undefined;
		floorNumber?: number | undefined;
	},
	user: AuthenticatedUser,
) {
	return prisma.$transaction(async (transaction) => {
		const node = await transaction.controllerNode.findFirst({
			where: { id, ...getBuildingScope(user) },
			select: { id: true },
		});
		if (!node) throw new AppError("Node not found", 404, "NODE_NOT_FOUND");

		const lockedNodes = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "ControllerNode" WHERE "id" = ${node.id} FOR UPDATE
    `;
		if (lockedNodes.length === 0) {
			throw new AppError("Node not found", 404, "NODE_NOT_FOUND");
		}

		if (input.totalPorts !== undefined) {
			const assignedChannels = await transaction.device.aggregate({
				where: { nodeId: node.id },
				_max: { channel: true },
			});
			if (
				assignedChannels._max.channel !== null &&
				assignedChannels._max.channel > input.totalPorts
			) {
				throw new AppError(
					"Cannot reduce totalPorts below the highest channel assigned to a connected device.",
					400,
					"TOTAL_PORTS_BELOW_ASSIGNED_CHANNEL",
				);
			}
		}

		const hasFloorUpdate =
			input.floor !== undefined || input.floorNumber !== undefined;
		const resolved = hasFloorUpdate
			? resolveFloor(input.floor, input.floorNumber)
			: undefined;

		return transaction.controllerNode.update({
			where: { id: node.id },
			data: {
				...(input.totalPorts === undefined
					? {}
					: { totalPorts: input.totalPorts }),
				...(resolved === undefined
					? {}
					: { floor: resolved.floor, floorNumber: resolved.floorNumber }),
			},
		});
	});
}

export async function removeNode(
	id: string,
	user: AuthenticatedUser,
): Promise<void> {
	await prisma.$transaction(async (transaction) => {
		const node = await transaction.controllerNode.findFirst({
			where: { id, ...getBuildingScope(user) },
			select: { id: true },
		});
		if (!node) throw new AppError("Node not found", 404, "NODE_NOT_FOUND");

		const lockedNodes = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "ControllerNode" WHERE "id" = ${node.id} FOR UPDATE
    `;
		if (lockedNodes.length === 0) {
			throw new AppError("Node not found", 404, "NODE_NOT_FOUND");
		}

		const connectedDevices = await transaction.device.count({
			where: { nodeId: node.id },
		});
		if (connectedDevices > 0) {
			throw new AppError(
				"Cannot delete module while devices are still connected to its ports. Remove or reassign the devices first.",
				400,
				"NODE_HAS_CONNECTED_DEVICES",
			);
		}

		await transaction.controllerNode.delete({ where: { id: node.id } });
	});
}

export async function updateNodeStatus(input: {
	buildingCode: string;
	hardwareUid: string;
	online: boolean;
	ipAddress?: string;
	wifiRssi?: number;
	totalPorts?: number;
}) {
	const node = await prisma.controllerNode.findFirst({
		where: {
			hardwareUid: input.hardwareUid,
			building: { code: input.buildingCode },
		},
	});
	if (!node) return null;

	const updated = await prisma.controllerNode.update({
		where: { id: node.id },
		data: {
			isOnline: input.online,
			lastSeenAt: new Date(),
			...(input.ipAddress === undefined ? {} : { ipAddress: input.ipAddress }),
			...(input.wifiRssi === undefined ? {} : { wifiRssi: input.wifiRssi }),
			...(input.totalPorts === undefined
				? {}
				: { totalPorts: input.totalPorts }),
		},
	});
	return updated;
}
