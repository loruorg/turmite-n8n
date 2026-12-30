import type { IDataObject } from 'n8n-workflow';

export interface TurmiteEvent {
	/** `payment.<status>`, `payout.<status>` or `test`. */
	name: string;
	data: IDataObject;
	deliveryId?: string;
}

/**
 * Reads the two bodies that Turmite sends: the envelope of a project endpoint, and the payment or
 * payout itself for an IPN callback URL. Returns null for a body that has no known object.
 */
export function readEvent(body: IDataObject): TurmiteEvent | null {
	const isEnvelope = typeof body.event === 'string' && isObject(body.data);
	const data = isEnvelope ? (body.data as IDataObject) : body;
	const deliveryId = isEnvelope ? String(body.delivery_id) : undefined;
	if (body.event === 'test' && isEnvelope) return { name: 'test', data, deliveryId };
	if (data.payment_id && data.payment_status) {
		return { name: `payment.${data.payment_status}`, data, deliveryId };
	}
	if (data.batch_withdrawal_id && data.status) {
		return { name: `payout.${data.status}`, data, deliveryId };
	}
	return null;
}

function isObject(value: unknown): value is IDataObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
