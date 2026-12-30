import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { isSignatureValid } from '../nodes/TurmiteTrigger/signature.ts';

interface Vector {
	name: string;
	body: string;
	secret: string;
	signature_v1: string;
	timestamp: number;
}

const vectors: Vector[] = JSON.parse(
	readFileSync(new URL('./fixtures/signatures.json', import.meta.url), 'utf8'),
);

test('accepts each signature that Turmite made', () => {
	assert.ok(vectors.length > 0);
	for (const { name, body, secret, signature_v1: signature, timestamp } of vectors) {
		const check = (raw: string, header: string, key = secret, now = timestamp) =>
			isSignatureValid(Buffer.from(raw), String(timestamp), header, key, now * 1000);
		assert.equal(check(body, signature), true, name);
		assert.equal(check(body, `v1=${'0'.repeat(64)}, ${signature}`), true, `${name}: two values`);
		assert.equal(check(`${body} `, signature), false, `${name}: other body`);
		assert.equal(check(body, signature, `${secret}x`), false, `${name}: other secret`);
		assert.equal(check(body, signature, secret, timestamp + 300), true, `${name}: 300 s`);
		assert.equal(check(body, signature, secret, timestamp + 301), false, `${name}: too old`);
		assert.equal(check(body, signature, secret, timestamp - 301), false, `${name}: too new`);
	}
});

test('refuses missing and malformed headers', () => {
	const body = Buffer.from('{}');
	const now = 1_761_220_800;
	const sign = (secret: string) =>
		`v1=${createHmac('sha256', secret).update(`${now}.{}`).digest('hex')}`;
	const check = (timestamp: string, signature: string, secret = 's') =>
		isSignatureValid(body, timestamp, signature, secret, now * 1000);
	assert.equal(check(String(now), sign('s')), true);
	assert.equal(check('', sign('s')), false);
	assert.equal(check(`${now}x`, sign('s')), false);
	assert.equal(check(String(now), ''), false);
	assert.equal(check(String(now), sign('s').slice(3)), false);
	assert.equal(check(String(now), 'v1=abc'), false);
	assert.equal(check(String(now), sign(''), ''), false);
});
