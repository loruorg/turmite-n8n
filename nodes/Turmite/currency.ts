import type { INodeProperties } from 'n8n-workflow';

import { listCurrencies, request } from './api';
import { limitFields, on, payCurrencyField, simplifyField } from './fields';
import { pick } from './objects';
import { amount, currencyCode, limitOf, simplified, type Operation } from './operation';

const SUMMARY = ['ticker', 'name', 'network', 'smart_contract', 'network_precision'];

export const currencyFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['currency'] } },
		options: [
			{
				name: 'Estimate Price',
				value: 'estimate',
				action: 'Estimate price in coin',
				description: 'Convert a price to a coin at the current rate',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many currencies',
				description: 'Retrieve the coins that the project accepts now',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 49.90',
		description: "The price in the currency of 'Price Currency', with a point for decimals",
		displayOptions: on(['currency'], ['estimate']),
	},
	{
		displayName: 'Price Currency',
		name: 'priceCurrency',
		type: 'string',
		default: 'usd',
		required: true,
		placeholder: 'e.g. eur',
		description: 'The currency of the price: a code such as usd or eur, or the ticker of a coin',
		displayOptions: on(['currency'], ['estimate']),
	},
	{ ...payCurrencyField, required: true, displayOptions: on(['currency'], ['estimate']) },
	...limitFields('currency'),
	simplifyField('currency', ['getAll']),
];

export const currencyOperations: Record<string, Operation> = {
	async estimate(context, item) {
		const value = context.getNodeParameter('amount', item);
		const qs = {
			amount: amount(context, value, 'Amount', item),
			currency_from: currencyCode(context, 'priceCurrency', item),
			currency_to: currencyCode(context, 'payCurrency', item),
		};
		return await request(context, 'GET', '/v1/estimate', { qs });
	},
	async getAll(context, item) {
		const currencies = (await listCurrencies(context)).slice(0, limitOf(context, item));
		if (!simplified(context, item)) return currencies;
		return currencies.map((currency) => pick(currency, SUMMARY));
	},
};
