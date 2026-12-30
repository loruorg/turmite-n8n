import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toPayment } from '../nodes/Turmite/objects.ts';
import { filled, toAmount, toInstant } from '../nodes/Turmite/values.ts';

test('an amount is plain decimal text above 0', () => {
	assert.equal(toAmount(' 49.90 '), '49.90');
	assert.equal(toAmount(49.9), '49.9');
	assert.equal(toAmount(1e-7), '0.0000001');
	assert.equal(toAmount(1234567), '1234567');
	assert.equal(toAmount('0.000000000000000001'), '0.000000000000000001');
	for (const wrong of ['', '0', '0.00', '-1', '49,90', '1e3', 'abc', '1.', null, undefined, NaN]) {
		assert.equal(toAmount(wrong), null, String(wrong));
	}
});

test('only the fields with a value go to Turmite, as text', () => {
	assert.deepEqual(filled({ order_id: 1042, a: '', b: ' x ', c: null }), {
		order_id: '1042',
		b: 'x',
	});
});

test('a time without an offset is in the time zone of the workflow', () => {
	assert.equal(toInstant('2026-10-01T00:00:00', 'Europe/Berlin'), '2026-09-30T22:00:00.000Z');
	assert.equal(toInstant('2026-12-01T00:00:00', 'Europe/Berlin'), '2026-11-30T23:00:00.000Z');
	assert.equal(toInstant('2026-10-01T00:00:00Z', 'Europe/Berlin'), '2026-10-01T00:00:00.000Z');
	assert.equal(toInstant('2026-10-01T00:00:00+05:30', 'UTC'), '2026-09-30T18:30:00.000Z');
	assert.equal(toInstant('2026-10-01', 'UTC'), '2026-10-01T00:00:00.000Z');
});

test('the IDs of a payment are text in each answer', () => {
	const raw = { payment_id: 5077125051, invoice_id: null, purchase_id: 6084815412, fee: {} };
	assert.deepEqual(toPayment(raw, false), {
		payment_id: '5077125051',
		invoice_id: null,
		purchase_id: '6084815412',
		fee: {},
	});
	assert.deepEqual(toPayment(raw, true), { payment_id: '5077125051', invoice_id: null });
});
