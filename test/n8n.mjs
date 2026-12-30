// A small client for the internal API of a running n8n, for the end-to-end test.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const OWNER = { email: 'owner@example.com', password: 'Password1234' };

/** Repeats a check until it returns a value. */
export async function until(what, check, tries = 80) {
	for (let i = 0; i < tries; i++) {
		const value = await check();
		if (value) return value;
		await sleep(250);
	}
	return assert.fail(`No result in ${tries / 4} s: ${what}`);
}

export async function connect(url) {
	let cookie = '';
	async function call(method, path, body, { allowFailure = false } = {}) {
		const response = await fetch(`${url}/rest${path}`, {
			method,
			headers: { 'content-type': 'application/json', cookie, 'browser-id': 'test' },
			body: body && JSON.stringify(body),
		});
		const text = await response.text();
		if (!response.ok && allowFailure) return null;
		assert.ok(response.ok, `${method} ${path}: ${response.status} ${text.slice(0, 500)}`);
		const set = response.headers.getSetCookie().map((value) => value.split(';')[0]);
		if (set.length > 0) cookie = set.join('; ');
		return JSON.parse(text).data;
	}

	const names = { firstName: 'Test', lastName: 'Owner' };
	const isNew = await call('POST', '/owner/setup', { ...OWNER, ...names }, { allowFailure: true });
	if (!isNew) await call('POST', '/login', { ...OWNER, emailOrLdapLoginId: OWNER.email });

	/** Imports a workflow of nodes in a row, and activates it. */
	async function activate(name, nodes) {
		const all = nodes.map((node, i) => ({
			id: randomUUID(),
			position: [220 * i, 0],
			parameters: {},
			...node,
		}));
		const connections = Object.fromEntries(
			all
				.slice(1)
				.map((node, i) => [
					all[i].name,
					{ main: [[{ node: node.name, type: 'main', index: 0 }]] },
				]),
		);
		const settings = { executionOrder: 'v1', saveDataSuccessExecution: 'all' };
		const { id, versionId } = await call('POST', '/workflows', {
			name,
			nodes: all,
			connections,
			settings,
			active: false,
		});
		// n8n 1 has no activate request.
		(await call('POST', `/workflows/${id}/activate`, { versionId }, { allowFailure: true })) ??
			(await call('PATCH', `/workflows/${id}`, { active: true, versionId }));
		return id;
	}

	let queue = Promise.resolve();

	return {
		call,
		credential: (type, data) => call('POST', '/credentials', { name: type, type, data }),
		testCredential: (id, type, data) =>
			call('POST', '/credentials/test', { credentials: { id, name: type, type, data } }),
		/** One workflow at a time, because n8n 1 mixes parallel transactions of SQLite. */
		activate(...args) {
			const result = queue.then(() => activate(...args));
			queue = result.catch(() => {});
			return result;
		},
		/** The finished executions of a workflow with the output of a node, oldest first. */
		async executions(workflowId, node) {
			const filter = encodeURIComponent(JSON.stringify({ workflowId }));
			const { results } = await call('GET', `/executions?filter=${filter}&limit=100`);
			const full = results
				.filter(({ status }) => !['new', 'running', 'waiting'].includes(status))
				.map(async ({ id, status }) => {
					const { data } = await call('GET', `/executions/${id}`);
					const { resultData } = unflatten(data);
					const items = resultData.runData?.[node]?.[0].data?.main[0] ?? [];
					return { status, error: resultData.error, output: items.map(({ json }) => json) };
				});
			return (await Promise.all(full)).reverse();
		},
	};
}

/** n8n saves an execution as a flat array, where a text is the index of another entry. */
function unflatten(data) {
	const entries = JSON.parse(data);
	const read = (value) => {
		if (typeof value === 'string') return resolve(Number(value));
		return value;
	};
	const cache = new Map();
	function resolve(index) {
		if (cache.has(index)) return cache.get(index);
		const entry = entries[index];
		if (typeof entry !== 'object' || entry === null) return entry;
		const result = Array.isArray(entry) ? [] : {};
		cache.set(index, result);
		for (const [key, value] of Object.entries(entry)) result[key] = read(value);
		return result;
	}
	return resolve(0);
}
