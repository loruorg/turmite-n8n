import {
	NodeConnectionTypes,
	NodeOperationError,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeListSearchResult,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import { listCurrencies, listPayments } from './api';
import { currencyFields, currencyOperations } from './currency';
import { invoiceFields, invoiceOperations } from './invoice';
import type { Operation } from './operation';
import { paymentFields, paymentOperations } from './payment';
import { payoutFields, payoutOperations } from './payout';

const PAYMENTS_LISTED = 100;

const OPERATIONS: Record<string, Record<string, Operation>> = {
	currency: currencyOperations,
	invoice: invoiceOperations,
	payment: paymentOperations,
	payout: payoutOperations,
};

export class Turmite implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Turmite',
		name: 'turmite',
		icon: { light: 'file:../../icons/turmite.svg', dark: 'file:../../icons/turmite.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Create crypto invoices and payments on your own Turmite server',
		defaults: { name: 'Turmite' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'turmiteApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Currency', value: 'currency' },
					{
						name: 'Invoice',
						value: 'invoice',
						description: 'A checkout page where the customer selects the coin',
					},
					{ name: 'Payment', value: 'payment', description: 'One payment in one coin' },
					{ name: 'Payout', value: 'payout' },
				],
				default: 'invoice',
			},
			...currencyFields,
			...invoiceFields,
			...paymentFields,
			...payoutFields,
		],
	};

	methods = {
		loadOptions: {
			async getCurrencies(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return (await listCurrencies(this)).map(({ name, ticker }) => ({
					name: `${name} (${ticker})`,
					value: String(ticker),
				}));
			},
		},
		listSearch: {
			async getPayments(this: ILoadOptionsFunctions): Promise<INodeListSearchResult> {
				const payments = await listPayments(this, {}, PAYMENTS_LISTED);
				return {
					results: payments.map((payment) => ({
						name: `${payment.order_id ?? payment.payment_id}: ${payment.price_amount} ${payment.price_currency}, ${payment.payment_status}`,
						value: String(payment.payment_id),
					})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const run = OPERATIONS[resource][operation];

		const output: INodeExecutionData[] = [];
		for (let item = 0; item < this.getInputData().length; item++) {
			try {
				const result = this.helpers.returnJsonArray(await run(this, item));
				output.push(...this.helpers.constructExecutionMetaData(result, { itemData: { item } }));
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: item });
				}
				output.push({ json: { error: (error as Error).message }, pairedItem: { item } });
			}
		}
		return [output];
	}
}
