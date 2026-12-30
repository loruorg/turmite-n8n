import type { IDataObject, INodeProperties } from 'n8n-workflow';

import { request } from './api';
import { on, simplifyField } from './fields';
import { toPayout } from './objects';
import { numericId, simplified, type Operation } from './operation';

export const payoutFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['payout'] } },
		options: [
			{
				name: 'Get Batch',
				value: 'getBatch',
				action: 'Get payouts of batch',
				description: 'Retrieve each payout of a batch with its status and transaction hash',
			},
		],
		default: 'getBatch',
	},
	{
		displayName: 'Batch ID',
		name: 'batchId',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 5000000713',
		description: "The ID of the batch. In a payout event it is 'batch_withdrawal_id'.",
		displayOptions: on(['payout'], ['getBatch']),
	},
	simplifyField('payout', ['getBatch']),
];

export const payoutOperations: Record<string, Operation> = {
	async getBatch(context, item) {
		const id = numericId(context, 'batchId', 'Batch ID', item);
		const { withdrawals } = await request(context, 'GET', `/v1/payout/${id}`);
		return (withdrawals as IDataObject[]).map((payout) =>
			toPayout(payout, simplified(context, item)),
		);
	},
};
