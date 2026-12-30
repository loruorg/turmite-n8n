import type { IDataObject } from 'n8n-workflow';

/** The decimal text of an amount above 0, or null. A number from an expression can be `1e-7`. */
export function toAmount(value: unknown): string | null {
	const text =
		typeof value === 'number'
			? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
			: String(value ?? '').trim();
	return /^\d+(\.\d+)?$/.test(text) && /[1-9]/.test(text) ? text : null;
}

/** The filled-in fields as text. */
export function filled(fields: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(fields)
			.map(([key, value]) => [key, String(value ?? '').trim()])
			.filter(([, value]) => value !== ''),
	);
}

/** An RFC 3339 time. A value without an offset is a time in the time zone of the workflow. */
export function toInstant(value: string, timeZone: string): string {
	if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return new Date(value).toISOString();
	const asUtc = new Date(`${value.trim().replace(' ', 'T')}Z`).getTime();
	// The second pass is for a time near a change of the offset.
	const first = asUtc - offsetAt(asUtc, timeZone);
	return new Date(asUtc - offsetAt(first, timeZone)).toISOString();
}

function offsetAt(time: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(time);
	const [year, month, day, hour, minute, second] = [
		'year',
		'month',
		'day',
		'hour',
		'minute',
		'second',
	].map((type) => Number(parts.find((part) => part.type === type)?.value));
	const local = Date.UTC(year, month - 1, day, hour, minute, second);
	return local - Math.floor(time / 1000) * 1000;
}
