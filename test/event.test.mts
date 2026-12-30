import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readEvent } from '../nodes/TurmiteTrigger/event.ts';
import { isChange, type History } from '../nodes/TurmiteTrigger/history.ts';

const payment = { payment_id: 5077125051, payment_status: 'finished', order_id: '1042' };
const payout = { id: '5000248325', batch_withdrawal_id: '5000000713', status: 'sent' };
const envelope = (event: string, data: object) => ({
	event,
	delivery_id: 'd1',
	created_at: 1,
	data,
});

test('reads the envelope of an endpoint and the body of an IPN', () => {
	const enveloped = { deliveryId: 'd1' };
	assert.deepEqual(readEvent(envelope('payment.finished', payment)), {
		...enveloped,
		name: 'payment.finished',
		data: payment,
	});
	assert.deepEqual(readEvent(envelope('payout.sent', payout)), {
		...enveloped,
		name: 'payout.sent',
		data: payout,
	});
	assert.equal(readEvent(envelope('test', { message: 'Test' }))?.name, 'test');
	assert.equal(readEvent(payment)?.name, 'payment.finished');
	assert.equal(readEvent(payout)?.name, 'payout.sent');
	assert.equal(readEvent(payment)?.deliveryId, undefined);
	for (const other of [{}, { event: 'test' }, envelope('other', {}), { event: 'x', data: [] }]) {
		assert.equal(readEvent(other), null);
	}
});

test('starts one time for each change of a payment', () => {
	const history: History = {};
	const change = (status: string, second: number, id = 1) =>
		isChange(history, {
			name: `payment.${status}`,
			data: { payment_id: id, updated_at: `2026-10-23T12:00:0${second}.000Z` },
		});
	assert.equal(change('waiting', 0), true);
	assert.equal(change('waiting', 0), false, 'a repeated delivery');
	assert.equal(change('partially_paid', 1), true);
	assert.equal(change('confirming', 2), true);
	assert.equal(change('partially_paid', 3), true, 'a second deposit that is too small');
	assert.equal(change('expired', 4), true);
	assert.equal(change('finished', 5), true, 'a late payment');
	assert.equal(change('finished', 6), false, 'a deposit after the payment finished');
	assert.equal(change('confirming', 2), false, 'an old status after a newer one');
	assert.equal(change('finished', 5), false);
	assert.equal(change('finished', 5, 2), true, 'another payment');
	assert.equal(change('refunded', 7), true);
});

test('keeps a payment and a payout with the same ID apart, and forgets the oldest', () => {
	const history: History = {};
	assert.equal(isChange(history, { name: 'payment.x', data: { payment_id: 7 } }), true);
	assert.equal(isChange(history, { name: 'payout.x', data: { id: '7' } }), true);
	for (let id = 100; id < 599; id++) {
		isChange(history, { name: 'payment.x', data: { payment_id: id } });
	}
	const keys = Object.keys(history.last ?? {});
	assert.equal(keys.length, 500);
	assert.equal(keys[0], 'payout:7');
	assert.equal(keys.at(-1), 'payment:598');
});
