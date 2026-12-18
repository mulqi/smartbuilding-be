export function resolveFloor(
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
