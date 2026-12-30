import type { IDataObject, INodeProperties } from 'n8n-workflow';

import { listPayments, request } from './api';
import {
	limitFields,
	on,
	orderFields,
	payCurrencyField,
	priceFields,
	simplifyField,
} from './fields';
import { toPayment } from './objects';
import { amount, currencyCode, limitOf, numericId, simplified, type Operation } from './operation';
import { filled, toInstant } from './values';

const CREATED_SUMMARY = [
	'payment_id',
	'payment_status',
	'order_id',
	'pay_address',
	'pay_amount',
	'pay_currency',
	'price_amount',
	'price_currency',
	'payment_url',
	'expiration_estimate_date',
];

export const paymentFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['payment'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create payment',
				description: 'Create a payment in one coin and get its address and the amount to send',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get payment',
				description: 'Retrieve a payment with its status and the amount received',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many payments',
				description: 'Retrieve a list of payments, newest first',
			},
		],
		default: 'create',
	},
	...priceFields('payment'),
	{ ...payCurrencyField, required: true, displayOptions: on(['payment'], ['create']) },
	{
		displayName: 'Payment',
		name: 'paymentId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: 'The payment to retrieve',
		displayOptions: on(['payment'], ['get']),
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: 'getPayments', searchable: false },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 5077125051',
				validation: [
					{
						type: 'regex',
						properties: { regex: '^\\s*\\d+\\s*$', errorMessage: 'A payment ID has only digits' },
					},
				],
			},
		],
	},
	...limitFields('payment'),
	simplifyField('payment', ['create', 'get', 'getAll']),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: on(['payment'], ['create']),
		options: [
			orderFields.cancelUrl,
			{
				displayName: 'Idempotency Key',
				name: 'idempotency_key',
				type: 'string',
				default: '',
				placeholder: 'e.g. order-1042',
				description:
					'A value of your own, for example the order number. A second request with the same key returns the first payment, also when the other fields are different.',
			},
			orderFields.ipnCallbackUrl,
			orderFields.orderDescription,
			orderFields.orderId,
			{
				displayName: 'Pay Amount',
				name: 'pay_amount',
				type: 'string',
				default: '',
				placeholder: 'e.g. 0.0015',
				description:
					'A fixed amount in the pay currency. Without it, Turmite converts the price at the current rate.',
			},
			{
				displayName: 'Purchase ID',
				name: 'purchase_id',
				type: 'string',
				default: '',
				description: 'Your reference for the purchase. Without it, Turmite makes a number.',
			},
			orderFields.successUrl,
		],
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: on(['payment'], ['getAll']),
		options: [
			{
				displayName: 'Created After',
				name: 'dateFrom',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Created Before',
				name: 'dateTo',
				type: 'dateTime',
				default: '',
			},
			{
				displayName: 'Invoice ID',
				name: 'invoiceId',
				type: 'string',
				default: '',
				placeholder: 'e.g. 4522625843',
				description: 'Only the payments of this invoice',
			},
			{
				displayName: 'Order ID',
				name: 'order_id',
				type: 'string',
				default: '',
				placeholder: 'e.g. 1042',
				description: 'Only the payments with this order number',
			},
			{
				displayName: 'Status',
				name: 'payment_status',
				type: 'options',
				default: 'finished',
				options: [
					{ name: 'Confirmed', value: 'confirmed' },
					{ name: 'Confirming', value: 'confirming' },
					{ name: 'Expired', value: 'expired' },
					{ name: 'Finished', value: 'finished', description: 'Paid in full' },
					{ name: 'Partially Paid', value: 'partially_paid' },
					{ name: 'Refunded', value: 'refunded' },
					{ name: 'Waiting', value: 'waiting' },
				],
			},
		],
	},
];

export const paymentOperations: Record<string, Operation> = {
	async create(context, item) {
		const price = context.getNodeParameter('priceAmount', item);
		const { pay_amount: payAmount, ...fields } = context.getNodeParameter(
			'additionalFields',
			item,
		) as IDataObject;
		const body: IDataObject = {
			...filled(fields),
			price_amount: amount(context, price, 'Price Amount', item),
			price_currency: currencyCode(context, 'priceCurrency', item),
			pay_currency: currencyCode(context, 'payCurrency', item),
		};
		if (payAmount) body.pay_amount = amount(context, payAmount, 'Pay Amount', item);
		const payment = await request(context, 'POST', '/v1/payment', { body });
		return toPayment(payment, simplified(context, item), CREATED_SUMMARY);
	},
	async get(context, item) {
		const id = numericId(context, 'paymentId', 'Payment', item);
		const payment = await request(context, 'GET', `/v1/payment/${id}`);
		return toPayment(payment, simplified(context, item));
	},
	async getAll(context, item) {
		const filters = filled(context.getNodeParameter('filters', item) as IDataObject);
		for (const key of ['dateFrom', 'dateTo']) {
			if (filters[key]) filters[key] = toInstant(String(filters[key]), context.getTimezone());
		}
		const payments = await listPayments(context, filters, limitOf(context, item));
		return payments.map((payment) => toPayment(payment, simplified(context, item)));
	},
};
