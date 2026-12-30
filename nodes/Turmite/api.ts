import {
	NodeApiError,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type JsonObject,
} from 'n8n-workflow';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

const TIMEOUT_MS = 20_000;
const PAGE_SIZE = 500;

export async function request(
	context: Context,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs }: { body?: IDataObject; qs?: IDataObject } = {},
): Promise<IDataObject> {
	const { url } = await context.getCredentials<{ url: string }>('turmiteApi');
	let answer: unknown;
	try {
		answer = await context.helpers.httpRequestWithAuthentication.call(context, 'turmiteApi', {
			method,
			url: `${url.trim().replace(/\/+$/, '')}${path}`,
			json: true,
			body,
			qs,
			timeout: TIMEOUT_MS,
			disableFollowRedirect: true,
		});
	} catch (error) {
		const failure = new NodeApiError(context.getNode(), error as JsonObject);
		const { message, description } = explain(error);
		// Set here, because n8n ignores the options for an error that it wrapped before.
		if (message) failure.message = message;
		if (description) failure.description = description;
		throw failure;
	}
	if (typeof answer !== 'object' || answer === null) {
		throw new NodeOperationError(
			context.getNode(),
			'The server did not answer with the data of a Turmite server',
			{ description: "Check 'Turmite URL' in the credential. It is the site URL, with its path." },
		);
	}
	return answer as IDataObject;
}

/** The newest payments first, up to the limit. */
export async function listPayments(
	context: Context,
	filters: IDataObject,
	limit = Infinity,
): Promise<IDataObject[]> {
	const size = Math.min(PAGE_SIZE, limit);
	// A payment made during the listing moves an older one to the next page, so it can come twice.
	const payments = new Map<unknown, IDataObject>();
	for (let page = 0; payments.size < limit; page++) {
		const qs = { ...filters, limit: size, page };
		const { data, pagesCount } = await request(context, 'GET', '/v1/payment', { qs });
		for (const payment of data as IDataObject[]) payments.set(payment.payment_id, payment);
		if (page + 1 >= (pagesCount as number)) break;
	}
	return [...payments.values()].slice(0, limit);
}

/** The currencies that the project accepts now. */
export async function listCurrencies(context: Context): Promise<IDataObject[]> {
	const { currencies } = await request(context, 'GET', '/v1/full-currencies');
	return (currencies as IDataObject[]).filter((currency) => currency.enable === true);
}

function explain(error: unknown): { message?: string; description?: string } {
	const { response, context, httpCode } = error as {
		response?: { status?: number; data?: unknown };
		context?: { data?: unknown };
		httpCode?: string | null;
	};
	const status = response?.status ?? Number(httpCode);
	if (status >= 300 && status < 400) {
		return {
			message: 'The Turmite URL redirects to a different address',
			description: "Set 'Turmite URL' in the credential to the final address, with https://.",
		};
	}
	if (status === 404) {
		return {
			message: 'Turmite has no payment or payout batch with this ID',
			description: 'Check the ID. An API key reads only the objects of its own project.',
		};
	}
	const data = (response?.data ?? context?.data) as { code?: string; message?: string } | undefined;
	if (!data?.code || !data.message) return {};
	return {
		message: data.message,
		description:
			status === 401
				? "Check 'API Key' in the credential. Turmite does not show a key again, so create a new one if necessary."
				: `Turmite code: ${data.code}`,
	};
}
