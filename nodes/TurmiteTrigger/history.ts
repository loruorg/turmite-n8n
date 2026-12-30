import type { TurmiteEvent } from './event';

const OBJECTS_KEPT = 500;

/** The last event name and `updated_at` of each payment and payout. */
type History = Record<string, [name: string, updatedAt: string]>;

/** The static data of the trigger node, which n8n saves in its database. */
export interface SavedHistory {
	last?: History;
}

// n8n saves the static data after the answer to a delivery, so the next delivery can come first.
const recent = new Map<string, History>();

/**
 * Records an event, and tells if it is a change. Turmite repeats a delivery without an answer, sends
 * `finished` again for each later deposit, and can deliver an old status after a newer one.
 */
export function isChange(
	nodeId: string,
	saved: SavedHistory,
	{ name, data }: TurmiteEvent,
): boolean {
	const history = newest(saved.last, recent.get(nodeId));
	const key = data.payment_id ? `payment:${data.payment_id}` : `payout:${data.id}`;
	const updatedAt = String(data.updated_at ?? '');
	const last = history[key];
	if (last && updatedAt < last[1]) return false;

	history[key] = [name, updatedAt];
	const kept = Object.entries(history)
		.sort(([, a], [, b]) => (a[1] < b[1] ? -1 : Number(a[1] > b[1])))
		.slice(-OBJECTS_KEPT);
	recent.set(nodeId, Object.fromEntries(kept));
	saved.last = Object.fromEntries(kept);
	return last?.[0] !== name;
}

function newest(a: History = {}, b: History = {}): History {
	const merged = { ...a };
	for (const [key, entry] of Object.entries(b)) {
		if (!merged[key] || entry[1] >= merged[key][1]) merged[key] = entry;
	}
	return merged;
}
