import { createHmac, timingSafeEqual } from 'crypto';

const TOLERANCE_SECONDS = 300;

/**
 * Checks `x-turmite-signature` (`v1=` and the hex HMAC-SHA256 of `<timestamp>.<raw body>`). The
 * header can hold more than one value, separated by commas.
 */
export function isSignatureValid(
	rawBody: Buffer,
	timestamp: string,
	signature: string,
	secret: string,
	now: number = Date.now(),
): boolean {
	const time = timestamp.trim();
	if (!secret || !/^\d{1,12}$/.test(time)) return false;
	if (Math.abs(now / 1000 - Number(time)) > TOLERANCE_SECONDS) return false;

	const expected = createHmac('sha256', secret).update(`${time}.`).update(rawBody).digest();
	return signature.split(',').some((part) => {
		const value = part.trim();
		if (!/^v1=[\da-f]{64}$/i.test(value)) return false;
		return timingSafeEqual(Buffer.from(value.slice(3), 'hex'), expected);
	});
}
