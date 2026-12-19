import { meterEvent } from "../telemetry/meter";
import { prisma } from "../../config/prisma";
import { assertBuildingAccess, getBuildingScope } from "../../middlewares/auth";
import { AppError } from "../../middlewares/errorHandler";
import type { AuthenticatedUser } from "../auth/auth.service";
import { resolveFloor } from "../../utils/resolveFloor";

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
		include: { meter: true, _count: { select: { devices: true } } },
	});
	return nodes.map((node) => ({
		...node,
		meter: node.meter ? meterEvent(node.buildingId, node.id, node.meter, node.isOnline) : null,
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
}) {
	const node = await prisma.controllerNode.findFirst({
		where: {
			hardwareUid: input.hardwareUid,
			building: { code: input.buildingCode },
		},
	});
	if (!node) return null;

	return prisma.$transaction(async (tx) => {
		if (!input.online) {
			await tx.$queryRaw`SELECT id FROM "ControllerNode" WHERE id = ${node.id} FOR UPDATE`;
			await tx.powerMeter.updateMany({ where: { nodeId: node.id }, data: { stale: true } });
			await tx.device.updateMany({ where: { nodeId: node.id }, data: { currentWatt: null, wattSource: "none" } });
		}
		return tx.controllerNode.update({
			include: { meter: true, devices: true },
			where: { id: node.id },
			data: {
				isOnline: input.online,
				...(input.online ? { lastSeenAt: new Date() } : {}),
				...(input.ipAddress === undefined ? {} : { ipAddress: input.ipAddress }),
				...(input.wifiRssi === undefined ? {} : { wifiRssi: input.wifiRssi }),
			},
		});
	});
}
