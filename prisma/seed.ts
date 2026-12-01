import "dotenv/config";
import bcrypt from "bcryptjs";
import { DeviceCategory, PrismaClient, Role } from "@prisma/client";
import { strongPasswordSchema } from "../src/modules/users/user.schema";

const prisma = new PrismaClient();

const floors = [
	{
		floorNumber: 1,
		node: { hardwareUid: "GV-ESP32-0001", name: "Ground Floor Controller" },
		devices: [
			{
				channel: 1,
				name: "Lobby Downlights",
				roomZone: "Main Lobby",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 180,
			},
			{
				channel: 2,
				name: "Reception Lighting",
				roomZone: "Reception",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 90,
			},
			{
				channel: 3,
				name: "Lobby Air Conditioning",
				roomZone: "Main Lobby",
				category: DeviceCategory.HVAC,
				ratedWatt: 1200,
			},
			{
				channel: 4,
				name: "Entrance CCTV",
				roomZone: "Main Entrance",
				category: DeviceCategory.SECURITY,
				ratedWatt: 24,
			},
		],
	},
	{
		floorNumber: 2,
		node: { hardwareUid: "GV-ESP32-0002", name: "Second Floor Controller" },
		devices: [
			{
				channel: 1,
				name: "Open Office Lighting",
				roomZone: "Open Office",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 240,
			},
			{
				channel: 2,
				name: "Meeting Room Lighting",
				roomZone: "Meeting Room",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 120,
			},
			{
				channel: 3,
				name: "Office Air Conditioning",
				roomZone: "Open Office",
				category: DeviceCategory.HVAC,
				ratedWatt: 1500,
			},
			{
				channel: 4,
				name: "Printer Outlet",
				roomZone: "Print Area",
				category: DeviceCategory.POWER_OUTLET,
				ratedWatt: 600,
			},
		],
	},
	{
		floorNumber: 3,
		node: { hardwareUid: "GV-ESP32-0003", name: "Third Floor Controller" },
		devices: [
			{
				channel: 1,
				name: "Training Room Lighting",
				roomZone: "Training Room",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 200,
			},
			{
				channel: 2,
				name: "Pantry Lighting",
				roomZone: "Pantry",
				category: DeviceCategory.LIGHTING,
				ratedWatt: 75,
			},
			{
				channel: 3,
				name: "Training Room Air Conditioning",
				roomZone: "Training Room",
				category: DeviceCategory.HVAC,
				ratedWatt: 1800,
			},
			{
				channel: 4,
				name: "Network Rack Outlet",
				roomZone: "IT Closet",
				category: DeviceCategory.POWER_OUTLET,
				ratedWatt: 350,
			},
		],
	},
];

async function seed(): Promise<void> {
	const adminPassword = getSeedPassword("SEED_ADMIN_PASSWORD");
	const buildingAdminPassword = getSeedPassword(
		"SEED_BUILDING_ADMIN_PASSWORD",
	);
	const operatorPassword = getSeedPassword("SEED_OPERATOR_PASSWORD");
	const building = await prisma.building.upsert({
		where: { code: "GARDA-HQ" },
		create: {
			code: "GARDA-HQ",
			name: "GardaVolt Headquarters",
			address: "Jakarta, Indonesia",
			timezone: "Asia/Jakarta",
		},
		update: {
			name: "GardaVolt Headquarters",
			address: "Jakarta, Indonesia",
			timezone: "Asia/Jakarta",
		},
	});

	for (const floor of floors) {
		const node = await prisma.controllerNode.upsert({
			where: { hardwareUid: floor.node.hardwareUid },
			create: {
				buildingId: building.id,
				hardwareUid: floor.node.hardwareUid,
				name: floor.node.name,
				floorNumber: floor.floorNumber,
				isOnline: true,
			},
			update: {
				buildingId: building.id,
				name: floor.node.name,
				floorNumber: floor.floorNumber,
				isOnline: true,
			},
		});

		for (const device of floor.devices) {
			await prisma.device.upsert({
				where: { nodeId_channel: { nodeId: node.id, channel: device.channel } },
				create: {
					buildingId: building.id,
					nodeId: node.id,
					channel: device.channel,
					name: device.name,
					roomZone: device.roomZone,
					floorNumber: floor.floorNumber,
					category: device.category,
					ratedWatt: device.ratedWatt,
				},
				update: {
					buildingId: building.id,
					name: device.name,
					roomZone: device.roomZone,
					floorNumber: floor.floorNumber,
					category: device.category,
					ratedWatt: device.ratedWatt,
				},
			});
		}
	}

	await Promise.all([
		seedUser({
			name: "GardaVolt Administrator",
			username: "admin",
			password: adminPassword,
			role: Role.SUPER_ADMIN,
			buildingId: null,
		}),
		seedUser({
			name: "GardaVolt Building Administrator",
			username: "admin_hq",
			password: buildingAdminPassword,
			role: Role.BUILDING_ADMIN,
			buildingId: building.id,
		}),
		seedUser({
			name: "GardaVolt Operator",
			username: "operator_hq",
			password: operatorPassword,
			role: Role.OPERATOR,
			buildingId: building.id,
		}),
	]);

	console.info(
		"Seeded 1 building, 3 floors, 3 controller nodes, 12 devices, and 3 users",
	);
}

function getSeedPassword(name: string): string {
	const value = process.env[name];
	if (value === undefined) {
		throw new Error(`${name} must be configured before running the seed`);
	}
	return strongPasswordSchema.parse(value);
}

async function seedUser(input: {
	name: string;
	username: string;
	password: string;
	role: Role;
	buildingId: string | null;
}): Promise<void> {
	const passwordHash = await bcrypt.hash(input.password, 12);
	await prisma.user.upsert({
		where: { username: input.username },
		create: {
			name: input.name,
			username: input.username,
			passwordHash,
			role: input.role,
			buildingId: input.buildingId,
		},
		update: {
			name: input.name,
			username: input.username,
			passwordHash,
			role: input.role,
			isActive: true,
			buildingId: input.buildingId,
		},
	});
}

seed()
	.catch((error: unknown) => {
		console.error("Database seed failed", error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
