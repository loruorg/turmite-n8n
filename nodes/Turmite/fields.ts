import type { INodeProperties } from 'n8n-workflow';

/** Shows a field only for these operations of a resource. */
export const on = (
	resource: string[],
	operation: string[],
	more: Record<string, boolean[]> = {},
): INodeProperties['displayOptions'] => ({ show: { resource, operation, ...more } });

export const limitFields = (resource: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: on([resource], ['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: on([resource], ['getAll'], { returnAll: [false] }),
	},
];

export const simplifyField = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	description: 'Whether to return a simplified version of the response instead of the raw data',
	displayOptions: on([resource], operation),
});

export const priceFields = (resource: string): INodeProperties[] => [
	{
		displayName: 'Price Amount',
		name: 'priceAmount',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 49.90',
		description: "The price in the currency of 'Price Currency', with a point for decimals",
		displayOptions: on([resource], ['create']),
	},
	{
		displayName: 'Price Currency',
		name: 'priceCurrency',
		type: 'string',
		default: 'usd',
		required: true,
		placeholder: 'e.g. eur',
		description: 'The currency of the price: a code such as usd or eur, or the ticker of a coin',
		displayOptions: on([resource], ['create']),
	},
];

export const payCurrencyField: INodeProperties = {
	displayName: 'Pay Currency Name or ID',
	name: 'payCurrency',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getCurrencies' },
	default: '',
	description:
		'The coin that the customer pays with. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

export const orderFields: Record<
	'cancelUrl' | 'ipnCallbackUrl' | 'orderDescription' | 'orderId' | 'successUrl',
	INodeProperties
> = {
	cancelUrl: {
		displayName: 'Cancel URL',
		name: 'cancel_url',
		type: 'string',
		default: '',
		placeholder: 'e.g. https://shop.example.com/cart',
		description: 'Where the return button leads after the payment expires',
	},
	ipnCallbackUrl: {
		displayName: 'IPN Callback URL',
		name: 'ipn_callback_url',
		type: 'string',
		default: '',
		placeholder: 'e.g. https://n8n.example.com/webhook/.../turmite',
		description:
			'Turmite sends each status change of this payment to this URL. It can be the production URL of a Turmite Trigger node that has the IPN secret of the project.',
	},
	orderDescription: {
		displayName: 'Order Description',
		name: 'order_description',
		type: 'string',
		default: '',
		placeholder: 'e.g. Order #1042',
		description: 'The text that the customer sees at checkout',
	},
	orderId: {
		displayName: 'Order ID',
		name: 'order_id',
		type: 'string',
		default: '',
		placeholder: 'e.g. 1042',
		description: 'Your order number. Each event of the payment has it.',
	},
	successUrl: {
		displayName: 'Success URL',
		name: 'success_url',
		type: 'string',
		default: '',
		placeholder: 'e.g. https://shop.example.com/orders/1042',
		description: 'Where the return button leads after the payment',
	},
};
