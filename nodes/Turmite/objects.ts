import type { IDataObject } from 'n8n-workflow';

// The API sends these IDs as numbers in some answers and as text in others.
const PAYMENT_IDS = ['payment_id', 'invoice_id', 'purchase_id'];

const PAYMENT_SUMMARY = [
	'payment_id',
	'payment_status',
	'order_id',
	'invoice_id',
	'price_amount',
	'price_currency',
	'pay_amount',
	'pay_currency',
	'actually_paid',
	'payment_url',
];

const PAYOUT_SUMMARY = [
	'id',
	'batch_withdrawal_id',
	'status',
	'address',
	'amount',
	'currency',
	'network',
	'hash',
	'error',
	'unique_external_id',
];

/** A payment with each ID as text. */
export function toPayment(
	source: IDataObject,
	simplify: boolean,
	summary = PAYMENT_SUMMARY,
): IDataObject {
	const payment = { ...source };
	for (const key of PAYMENT_IDS) {
		if (typeof payment[key] === 'number') payment[key] = String(payment[key]);
	}
	return simplify ? pick(payment, summary) : payment;
}

export function toPayout(source: IDataObject, simplify: boolean): IDataObject {
	return simplify ? pick(source, PAYOUT_SUMMARY) : source;
}

export function pick(source: IDataObject, keys: string[]): IDataObject {
	return Object.fromEntries(keys.filter((key) => key in source).map((key) => [key, source[key]]));
}
