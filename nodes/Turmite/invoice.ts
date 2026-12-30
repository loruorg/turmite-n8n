import type { IDataObject, INodeProperties } from 'n8n-workflow';

import { request } from './api';
import { on, orderFields, payCurrencyField, priceFields, simplifyField } from './fields';
import { pick } from './objects';
import { amount, currencyCode, simplified, type Operation } from './operation';
import { filled } from './values';

const SUMMARY = [
	'id',
	'invoice_url',
	'order_id',
	'order_description',
	'price_amount',
	'price_currency',
	'pay_currency',
	'created_at',
	'expiration_estimate_date',
];

export const invoiceFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['invoice'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create invoice',
				description:
					'Create an invoice and get the URL of its checkout page, where the customer selects the coin',
			},
		],
		default: 'create',
	},
	...priceFields('invoice'),
	simplifyField('invoice', ['create']),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: on(['invoice'], ['create']),
		options: [
			orderFields.cancelUrl,
			orderFields.ipnCallbackUrl,
			orderFields.orderDescription,
			orderFields.orderId,
			{ ...payCurrencyField, name: 'pay_currency' },
			orderFields.successUrl,
		],
	},
];

export const invoiceOperations: Record<string, Operation> = {
	async create(context, item) {
		const price = context.getNodeParameter('priceAmount', item);
		const body = {
			...filled(context.getNodeParameter('additionalFields', item) as IDataObject),
			price_amount: amount(context, price, 'Price Amount', item),
			price_currency: currencyCode(context, 'priceCurrency', item),
		};
		const invoice = await request(context, 'POST', '/v1/invoice', { body });
		return simplified(context, item) ? pick(invoice, SUMMARY) : invoice;
	},
};
