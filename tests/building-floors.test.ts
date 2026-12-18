import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Role } from "@prisma/client";
import { prisma } from "../src/config/prisma";
import { listBuildingPhotos, updateBuilding } from "../src/modules/buildings/building.service";

// Run against a migrated, disposable PostgreSQL database with NODE_ENV=test.
test(
  "floor changes stay within the assigned building",
  { skip: process.env.NODE_ENV !== "test" },
  async (t) => {
    const code = randomUUID().slice(0, 16);
    const building = await prisma.building.create({
      data: { code, name: "Floor test", floors: ["A", "B"] },
    });
    const buildingId = building.id;
    t.after(async () => {
      await prisma.building.delete({ where: { id: buildingId } });
      await prisma.$disconnect();
    });

    const admin = { id: "test", username: "test", role: Role.BUILDING_ADMIN, buildingId };
    const input = { floors: ["B", "A", "C"] };
    await assert.rejects(updateBuilding(buildingId, input, { ...admin, buildingId: "other" }), {
      statusCode: 404,
    });
    await assert.rejects(updateBuilding(buildingId, input, { ...admin, buildingId: null }), {
      statusCode: 403,
    });
    await assert.rejects(updateBuilding(buildingId, input, { ...admin, role: Role.OPERATOR }), {
      statusCode: 403,
    });
    await assert.rejects(updateBuilding(buildingId, { ...input, timezone: "UTC" }, admin), {
      statusCode: 403,
    });
    await assert.rejects(updateBuilding(buildingId, { floors: ["A"] }, admin), { statusCode: 403 });

    const location = { buildingId, name: "Test", floorNumber: 1 };
    const node = await prisma.controllerNode.create({
      data: { ...location, hardwareUid: code, floor: "A" },
    });
    const device = await prisma.device.create({
      data: { ...location, nodeId: node.id, floor: "B", roomZone: "Test", channel: 1 },
    });
    await updateBuilding(buildingId, input, admin);
    const saved = await prisma.building.findUniqueOrThrow({ where: { id: buildingId } });
    assert.deepEqual(saved.floors, input.floors);
    assert.equal(saved.name, building.name);
    assert.equal(
      (await prisma.controllerNode.findUniqueOrThrow({ where: { id: node.id } })).floor,
      "B",
    );
    assert.equal((await prisma.device.findUniqueOrThrow({ where: { id: device.id } })).floor, "A");

    const garda = { ...admin, role: Role.SUPER_ADMIN, buildingId: null };
    const data = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
    const photos = [
      { floor: "", data },
      { floor: "B", data },
    ];
    const edit = { name: "Updated", photos };
    await assert.rejects(updateBuilding(buildingId, edit, { ...admin, role: Role.OPERATOR }), {
      statusCode: 403,
    });
    await assert.rejects(updateBuilding(buildingId, edit, { ...admin, buildingId: "other" }), {
      statusCode: 404,
    });
    await assert.rejects(listBuildingPhotos(buildingId, { ...admin, buildingId: "other" }), {
      statusCode: 404,
    });
    const updated = await updateBuilding(buildingId, edit, admin);
    assert.equal(updated.name, edit.name);
    assert.deepEqual(await listBuildingPhotos(buildingId, garda), { "": data, B: data });
    await assert.rejects(
      updateBuilding(
        buildingId,
        {
          ...edit,
          expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
        },
        admin,
      ),
      { statusCode: 409 },
    );
    await assert.rejects(
      updateBuilding(
        buildingId,
        {
          floors: ["A", "C"],
          removedFloors: ["B"],
        },
        garda,
      ),
      { code: "FLOOR_IN_USE" },
    );

    const renamed = await updateBuilding(buildingId, { floors: ["Lobby", "A", "C"] }, garda);
    assert.equal(renamed.floors[0], "Lobby");
    assert.deepEqual(await listBuildingPhotos(buildingId, admin), { "": data, Lobby: data });
    await updateBuilding(buildingId, { photos: [{ floor: "Lobby", data: null }] }, garda);
    assert.deepEqual(await listBuildingPhotos(buildingId, admin), { "": data });
  },
);
