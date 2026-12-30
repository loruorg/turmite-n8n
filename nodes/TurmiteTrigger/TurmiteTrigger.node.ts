import {
	NodeConnectionTypes,
	type ICredentialsDecrypted,
	type ICredentialTestFunctions,
	type IDataObject,
	type INodeCredentialTestResult,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { toPayment, toPayout } from '../Turmite/objects';
import { readEvent, type TurmiteEvent } from './event';
import { isChange, type SavedHistory } from './history';
import { isSignatureValid } from './signature';

export class TurmiteTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Turmite Trigger',
		name: 'turmiteTrigger',
		icon: { light: 'file:../../icons/turmite.svg', dark: 'file:../../icons/turmite.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when a crypto payment or a payout changes in Turmite',
		defaults: { name: 'Turmite Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'turmiteWebhookApi', required: true, testedBy: 'turmiteSecretTest' }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'turmite',
				rawBody: true,
			},
		],
		properties: [
			{
				displayName:
					'In Turmite, open <b>Webhooks</b> and add the production URL of this node as an endpoint. Turmite shows the signing secret one time: save it in the credential. For the payments of one shop, you can use the URL as the IPN callback URL instead, with the IPN secret of the project.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['payment.finished'],
				description: 'The changes that start the workflow',
				options: [
					{
						name: 'Payment Confirmed',
						value: 'payment.confirmed',
						description: 'The deposit has enough confirmations. Payment Finished follows.',
					},
					{
						name: 'Payment Confirming',
						value: 'payment.confirming',
						description: 'A deposit is on the chain and waits for confirmations',
					},
					{
						name: 'Payment Expired',
						value: 'payment.expired',
						description:
							'The payment window closed without enough funds. A late deposit can still finish the payment.',
					},
					{
						name: 'Payment Finished',
						value: 'payment.finished',
						description: 'The payment is complete. Ship the order on this event only.',
					},
					{
						name: 'Payment Partially Paid',
						value: 'payment.partially_paid',
						description: 'The customer sent less than the amount',
					},
					{
						name: 'Payment Refunded',
						value: 'payment.refunded',
						description: 'An admin marked the payment as refunded',
					},
					{
						name: 'Payment Waiting',
						value: 'payment.waiting',
						description: 'A payment was created',
					},
					{ name: 'Payout Cancelled', value: 'payout.cancelled' },
					{ name: 'Payout Failed', value: 'payout.failed' },
					{
						name: 'Payout Initiated',
						value: 'payout.initiated',
						description: 'A node accepted the transaction',
					},
					{
						name: 'Payout Needs Review',
						value: 'payout.needs-review',
						description: 'Turmite cannot tell if the payout went out. An admin must check it.',
					},
					{
						name: 'Payout Pending',
						value: 'payout.pending',
						description: 'The payout is cleared to send',
					},
					{
						name: 'Payout Rejected',
						value: 'payout.rejected',
						description: 'An admin rejected the payout',
					},
					{
						name: 'Payout Sent',
						value: 'payout.sent',
						description: 'The transaction has its confirmations',
					},
					{
						name: 'Payout Signing',
						value: 'payout.signing',
						description: 'The transaction is signed and not sent yet',
					},
					{
						name: 'Payout Waiting for Approval',
						value: 'payout.pending-approval',
						description: 'A limit holds the payout until an admin approves it',
					},
					{
						name: 'Payout Waiting for Code',
						value: 'payout.pending-otp-verification',
						description: 'The payout waits for a two-factor code',
					},
					{
						name: 'Test Event',
						value: 'test',
						description:
							'You clicked Send Test in Turmite. In the editor, a test event always comes through.',
					},
				],
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
			},
		],
	};

	methods = {
		credentialTest: {
			async turmiteSecretTest(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted,
			): Promise<INodeCredentialTestResult> {
				// Turmite has no request that tests a signing secret, so only its form is checked.
				const secret = String(credential.data?.signingSecret ?? '').trim();
				return /^[\da-f]{48}$/.test(secret)
					? { status: 'OK', message: 'The secret has the correct form' }
					: { status: 'Error', message: 'A signing secret has 48 characters: 0 to 9 and a to f' };
			},
		},
	};

	// A person adds the URL in Turmite, so there is nothing to register or remove here.
	webhookMethods = {
		default: {
			async checkExists(): Promise<boolean> {
				return true;
			},
			async create(): Promise<boolean> {
				return true;
			},
			async delete(): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		const answer = (status: number, body: IDataObject): IWebhookResponseData => {
			this.getResponseObject().status(status).json(body);
			return { noWebhookResponse: true };
		};

		const { signingSecret } = await this.getCredentials<{ signingSecret: string }>(
			'turmiteWebhookApi',
		);
		if (!request.rawBody) await request.readRawBody();
		const header = (name: string) => String(request.headers[name] ?? '');
		const isSigned = isSignatureValid(
			request.rawBody,
			header('x-turmite-timestamp'),
			header('x-turmite-signature'),
			signingSecret.trim(),
		);
		if (!isSigned) return answer(401, { ok: false, error: 'The signature is not valid.' });

		const body = parse(request.rawBody);
		if (!body) return answer(400, { ok: false, error: 'The body is not a JSON object.' });
		const event = readEvent(body);
		if (!event || !shouldStart(this, event)) return answer(200, { ok: true });

		const simplify = this.getNodeParameter('simplify') as boolean;
		const item = {
			event: event.name,
			delivery_id: event.deliveryId ?? header('x-turmite-delivery'),
			...toOutput(event, simplify),
		};
		return { ...answer(200, { ok: true }), workflowData: [this.helpers.returnJsonArray(item)] };
	}
}

function shouldStart(context: IWebhookFunctions, event: TurmiteEvent): boolean {
	const isEditor = context.getMode() === 'manual';
	const isTest = event.name === 'test';
	if (isEditor && isTest) return true;
	const isSelected = (context.getNodeParameter('events') as string[]).includes(event.name);
	if (isEditor || isTest) return isSelected;
	// Each event is recorded, also one that is not selected.
	const nodeId = `${context.getWorkflow().id}:${context.getNode().id}`;
	const saved = context.getWorkflowStaticData('node') as SavedHistory;
	return isChange(nodeId, saved, event) && isSelected;
}

function toOutput({ name, data }: TurmiteEvent, simplify: boolean): IDataObject {
	if (name.startsWith('payment.')) return toPayment(data, simplify);
	return name.startsWith('payout.') ? toPayout(data, simplify) : data;
}

function parse(rawBody: Buffer): IDataObject | null {
	try {
		const body: unknown = JSON.parse(rawBody.toString('utf8'));
		return typeof body === 'object' && !Array.isArray(body) ? (body as IDataObject | null) : null;
	} catch {
		// The caller answers 400.
		return null;
	}
}
