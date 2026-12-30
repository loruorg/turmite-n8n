// Tests the installed package in a running n8n against a real Turmite server in demo mode.
// Usage: e2e.mjs N8N_URL, with TURMITE_URL, TURMITE_API_KEY and TURMITE_IPN_SECRET, and
//   TURMITE_PAY     a command that pays: `pay ORDER_ID [COIN] [FRACTION] [CONFIRMATIONS]`,
//                   and changes a payment by hand: `action ORDER_ID mark-paid|refunded`

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

import { connect, until } from './n8n.mjs';

const { TURMITE_URL, TURMITE_API_KEY, TURMITE_IPN_SECRET, TURMITE_PAY } = process.env;
const url = process.argv[2];
const run = randomBytes(3).toString('hex');
const exec = promisify(execFile);
const testbed = async (...args) => JSON.parse((await exec(TURMITE_PAY, args)).stdout);
const n8n = await connect(url);

// In the n8n container, localhost can be the IPv6 address, where the test server does not listen.
const api = { url: TURMITE_URL.replace('//localhost', '//127.0.0.1'), apiKey: TURMITE_API_KEY };
const apiCredential = await n8n.credential('turmiteApi', api);
const hook = { signingSecret: TURMITE_IPN_SECRET };
const hookCredential = await n8n.credential('turmiteWebhookApi', hook);
const credentials = {
	turmiteApi: { id: apiCredential.id, name: 'Turmite' },
	turmiteWebhookApi: { id: hookCredential.id, name: 'Turmite' },
};

async function testCredentials() {
	const check = async (expected, data) => {
		const result = await n8n.testCredential(apiCredential.id, 'turmiteApi', { ...api, ...data });
		assert.equal(result.status, expected, `${JSON.stringify(Object.keys(data))} ${result.message}`);
		return result.message;
	};
	await check('OK', {});
	await check('OK', { url: ` ${api.url}/ ` });
	await check('Error', { apiKey: 'tm_wrong' });
	assert.match(await check('Error', { url }), /no Turmite server/);
	const checkSecret = async (signingSecret) =>
		(await n8n.testCredential(hookCredential.id, 'turmiteWebhookApi', { signingSecret })).status;
	assert.equal(await checkSecret(TURMITE_IPN_SECRET), 'OK');
	assert.equal(await checkSecret('tm_wrong'), 'Error');
	console.log('ok: credentials');
}

const noOp = { name: 'Next', type: 'n8n-nodes-base.noOp', typeVersion: 1 };

/** Activates a trigger, and returns its URL and its workflow. */
async function trigger(parameters) {
	const webhookId = randomUUID();
	const node = {
		name: 'Turmite Trigger',
		type: 'n8n-nodes-turmite.turmiteTrigger',
		typeVersion: 1,
		webhookId,
		parameters,
		credentials: { turmiteWebhookApi: credentials.turmiteWebhookApi },
	};
	const id = await n8n.activate(`Trigger ${webhookId}`, [node, noOp]);
	const target = `${url}/webhook/${webhookId}/turmite`;
	// n8n 2 answers the activation before it registers the webhook.
	await until('the webhook', async () => (await fetch(target, { method: 'POST' })).status === 401);
	return { url: target, items: () => outputs(id) };
	async function outputs() {
		const executions = await n8n.executions(id, 'Turmite Trigger');
		assert.ok(executions.every(({ status }) => status === 'success'));
		return executions.flatMap(({ output }) => output);
	}
}

/** Runs the Turmite node one time, in a workflow that a webhook starts. */
async function node(resource, operation, parameters, { items = [{}], settings = {} } = {}) {
	const path = randomUUID();
	const options = {
		path,
		httpMethod: 'POST',
		responseMode: 'lastNode',
		responseData: 'allEntries',
	};
	const split = { fieldToSplitOut: 'body.items', options: {} };
	const id = await n8n.activate(`${resource} ${operation} ${path}`, [
		{
			name: 'Webhook',
			type: 'n8n-nodes-base.webhook',
			typeVersion: 2,
			webhookId: path,
			parameters: options,
		},
		{ name: 'Split', type: 'n8n-nodes-base.splitOut', typeVersion: 1, parameters: split },
		{
			name: 'Turmite',
			type: 'n8n-nodes-turmite.turmite',
			typeVersion: 1,
			credentials: { turmiteApi: credentials.turmiteApi },
			parameters: { resource, operation, ...parameters },
			...settings,
		},
	]);
	const start = () =>
		fetch(`${url}/webhook/${path}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ items }),
		});
	const response = await until('the webhook', async () => {
		const answer = await start();
		return answer.status !== 404 && answer;
	});
	const output = await response.json();
	if (response.ok) return output;
	const [execution] = await n8n.executions(id, 'Turmite');
	return { failed: execution.error };
}

const paid = await trigger({ events: ['payment.finished', 'payment.refunded'] });
const all = await trigger({
	events: ['payment.waiting', 'payment.partially_paid', 'payment.finished', 'payment.refunded'],
	simplify: false,
});

async function invoice(orderId, target, extra = {}) {
	const [created] = await node('invoice', 'create', {
		priceAmount: '49.90',
		priceCurrency: 'EUR',
		additionalFields: { order_id: orderId, ipn_callback_url: target.url, ...extra },
	});
	assert.match(created.invoice_url, new RegExp(`^${TURMITE_URL}/i/`));
	assert.deepEqual([created.price_amount, created.price_currency], ['49.9', 'eur']);
	return created;
}
const of = async (target, orderId) =>
	(await target.items()).filter((item) => item.order_id === orderId);
const events = async (target, orderId) => (await of(target, orderId)).map(({ event }) => event);

async function testPaid() {
	const orderId = `${run}-paid`;
	const created = await invoice(orderId, paid, { order_description: `Order #${orderId}` });
	const payment = await testbed('pay', orderId);
	const [item] = await until('payment.finished', async () => {
		const found = await of(paid, orderId);
		return found.length > 0 && found;
	});
	assert.equal(item.event, 'payment.finished');
	assert.equal(item.payment_id, String(payment.payment_id));
	assert.equal(item.invoice_id, created.id);
	assert.equal(item.price_amount, 49.9);
	assert.ok(item.delivery_id);
	assert.equal('fee' in item, false);

	const [read] = await node('payment', 'get', { paymentId: byId(item.payment_id) });
	assert.equal(read.payment_status, 'finished');
	assert.equal(read.payment_id, item.payment_id);

	await testbed('action', orderId, 'refunded');
	await until('payment.refunded', async () => (await events(paid, orderId)).length === 2);
	assert.deepEqual(await events(paid, orderId), ['payment.finished', 'payment.refunded']);
	console.log('ok: paid, then refunded');
}

async function testPartlyPaid() {
	const orderId = `${run}-half`;
	await invoice(orderId, all);
	await testbed('pay', orderId, 'btc', '0.5');
	await until('partially_paid', async () =>
		(await events(all, orderId)).includes('payment.partially_paid'),
	);
	assert.equal((await events(all, orderId)).includes('payment.finished'), false);
	await testbed('pay', orderId, 'btc', '0.5');
	await until('finished', async () => (await events(all, orderId)).includes('payment.finished'));
	const items = await of(all, orderId);
	// The test pays at once, so `waiting` can arrive after a newer status and start nothing.
	const changes = items.map(({ event }) => event).filter((event) => event !== 'payment.waiting');
	assert.deepEqual(changes, ['payment.partially_paid', 'payment.finished']);
	assert.ok(items.every((item) => item.fee && typeof item.payment_id === 'string'));
	console.log('ok: half paid, then the rest');
}

function deliver(target, body, { secret = TURMITE_IPN_SECRET, time = Date.now() / 1000 } = {}) {
	const text = typeof body === 'string' ? body : JSON.stringify(body);
	const timestamp = String(Math.floor(time));
	const mac = createHmac('sha256', secret).update(`${timestamp}.${text}`).digest('hex');
	return fetch(target.url, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-turmite-timestamp': timestamp,
			'x-turmite-signature': `v1=${mac}`,
			'x-turmite-delivery': 'delivery-1',
		},
		body: text,
	}).then(({ status }) => status);
}

async function testDeliveries() {
	const target = await trigger({ events: ['payment.finished', 'payout.sent', 'test'] });
	const payment = (status, second, more = {}) => ({
		payment_id: 5077125051,
		payment_status: status,
		order_id: '1042',
		updated_at: `2026-10-23T12:00:0${second}.000Z`,
		...more,
	});
	const envelope = (event, data) => ({ event, delivery_id: 'envelope-1', created_at: 1, data });
	const payout = { id: '5000248325', batch_withdrawal_id: '5000000713', status: 'sent', fee: '1' };

	const finished = payment('finished', 5);
	assert.equal(await deliver(target, finished, { secret: 'x' }), 401);
	assert.equal(await deliver(target, finished, { time: Date.now() / 1000 - 301 }), 401);
	assert.equal(await deliver(target, '[]'), 400);
	for (const body of [
		payment('confirming', 4),
		finished,
		finished,
		payment('finished', 6, { actually_paid: 2 }),
		payment('confirming', 4),
		envelope('payment.finished', payment('finished', 6)),
		envelope('payout.sent', payout),
		envelope('test', { message: 'Test event from Turmite.' }),
	]) {
		assert.equal(await deliver(target, body), 200);
	}
	await until('three executions', async () => (await target.items()).length >= 3);
	await sleep(1500);
	const items = await target.items();
	assert.deepEqual(items.map(({ event }) => event).sort(), [
		'payment.finished',
		'payout.sent',
		'test',
	]);
	const byEvent = Object.fromEntries(items.map((item) => [item.event, item]));
	assert.equal(byEvent['payment.finished'].delivery_id, 'delivery-1');
	assert.equal(byEvent['payout.sent'].delivery_id, 'envelope-1');
	assert.equal(byEvent['payout.sent'].id, payout.id);
	assert.equal(byEvent.test.message, 'Test event from Turmite.');
	console.log('ok: wrong signature, repeated and old deliveries, payout and test events');
}

const byId = (value) => ({ __rl: true, mode: 'id', value });

async function testPayments() {
	const orders = [`${run}-a`, `${run}-b`];
	const parameters = {
		priceAmount: '={{ $json.price }}',
		priceCurrency: 'usd',
		payCurrency: 'btc',
		additionalFields: { order_id: '={{ $json.order }}', idempotency_key: '={{ $json.order }}' },
	};
	const items = orders.map((order, i) => ({ order, price: 25 + i }));
	const created = await node('payment', 'create', parameters, { items });
	assert.deepEqual(
		created.map(({ order_id }) => order_id),
		orders,
	);
	assert.ok(
		created.every((p) => p.pay_address && p.pay_amount > 0 && p.payment_status === 'waiting'),
	);
	const again = await node('payment', 'create', parameters, { items });
	assert.deepEqual(
		again.map((p) => p.payment_id),
		created.map((p) => p.payment_id),
	);

	const listed = await node('payment', 'getAll', {
		returnAll: true,
		filters: { order_id: orders[0] },
	});
	assert.deepEqual(
		listed.map((p) => p.payment_id),
		[created[0].payment_id],
	);
	const filters = { payment_status: 'waiting', dateFrom: '2026-01-01T00:00:00' };
	assert.equal((await node('payment', 'getAll', { limit: 2, filters })).length, 2);
	const none = { dateTo: '2020-01-01T00:00:00' };
	assert.deepEqual(
		await node('payment', 'getAll', { filters: none }, { settings: { alwaysOutputData: true } }),
		[{}],
	);
	const [raw] = await node('payment', 'getAll', { limit: 1, simplify: false });
	assert.ok(raw.fee);
	console.log('ok: create payments, idempotency key, list payments');
}

async function testReference() {
	const currencies = await node('currency', 'getAll', { returnAll: true });
	assert.ok(currencies.some(({ ticker, network }) => ticker === 'btc' && network === 'btc'));
	const [estimate] = await node('currency', 'estimate', {
		amount: '100',
		priceCurrency: 'usd',
		payCurrency: 'btc',
	});
	assert.ok(Number(estimate.estimated_amount) > 0);

	const lookup = (kind, methodName, extra = {}) =>
		n8n.call('POST', `/dynamic-node-parameters/${kind}`, {
			path: 'parameters.x',
			nodeTypeAndVersion: { name: 'n8n-nodes-turmite.turmite', version: 1 },
			methodName,
			currentNodeParameters: {},
			credentials: { turmiteApi: credentials.turmiteApi },
			...extra,
		});
	assert.ok((await lookup('options', 'getCurrencies')).some(({ value }) => value === 'btc'));
	const { results } = await lookup('resource-locator-results', 'getPayments');
	assert.ok(results.every(({ name, value }) => name && /^\d+$/.test(value)));
	console.log('ok: currencies, estimate and lists');
}

async function testRefusals() {
	const refusal = async (...args) => (await node(...args)).failed;
	const create = { priceCurrency: 'usd', payCurrency: 'btc' };
	const wrongAmount = await refusal('payment', 'create', { ...create, priceAmount: '49,90' });
	assert.match(wrongAmount.message, /'Price Amount' must be a number above 0/);
	const wrongCoin = await refusal('payment', 'create', {
		...create,
		payCurrency: 'nocoin',
		priceAmount: '1',
	});
	assert.match(wrongCoin.message, /nocoin/i);
	const unknown = await refusal('payment', 'get', { paymentId: byId('1') });
	assert.match(unknown.message, /no payment or payout batch with this ID/);
	assert.match(
		(await refusal('payout', 'getBatch', { batchId: '1' })).message,
		/no payment or payout/,
	);

	// An item that fails does not stop the others.
	const items = [{ price: 'x' }, { price: 5 }];
	const mixed = await node(
		'invoice',
		'create',
		{ priceAmount: '={{ $json.price }}', priceCurrency: 'usd' },
		{ items, settings: { onError: 'continueRegularOutput' } },
	);
	assert.match(mixed[0].error, /must be a number/);
	assert.equal(mixed[1].price_amount, '5');
	console.log('ok: refusals');
}

const tests = [
	testCredentials,
	testPaid,
	testPartlyPaid,
	testDeliveries,
	testPayments,
	testReference,
	testRefusals,
];
const results = await Promise.allSettled(tests.map((test) => test()));
const failures = results.filter(({ status }) => status === 'rejected');
for (const { reason } of failures) console.error('FAIL', reason);
console.log(`${tests.length - failures.length} of ${tests.length} passed`);
process.exit(failures.length > 0 ? 1 : 0);
