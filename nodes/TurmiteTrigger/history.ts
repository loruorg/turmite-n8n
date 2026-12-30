import type { TurmiteEvent } from './event';

const OBJECTS_KEPT = 500;

export interface History {
	/** The last event name and `updated_at` of each payment and payout. */
	last?: Record<string, [name: string, updatedAt: string]>;
}

/**
 * Records an event, and tells if it is a change. Turmite repeats a delivery without an answer, sends
 * `finished` again for each later deposit, and can deliver an old status after a newer one.
 */
export function isChange(history: History, { name, data }: TurmiteEvent): boolean {
	// The prefix also keeps the keys in the order of their insertion.
	const key = data.payment_id ? `payment:${data.payment_id}` : `payout:${data.id}`;
	const updatedAt = String(data.updated_at ?? '');
	const { [key]: last, ...others } = history.last ?? {};
	if (last && updatedAt < last[1]) return false;

	const entries = [...Object.entries(others), [key, [name, updatedAt]] as const];
	history.last = Object.fromEntries(entries.slice(-OBJECTS_KEPT)) as History['last'];
	return last?.[0] !== name;
}
