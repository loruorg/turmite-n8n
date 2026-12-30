import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

export class TurmiteWebhookApi implements ICredentialType {
	name = 'turmiteWebhookApi';

	displayName = 'Turmite Webhook API';

	icon: Icon = { light: 'file:../icons/turmite.svg', dark: 'file:../icons/turmite.dark.svg' };

	documentationUrl = 'https://turmite.com/docs/webhooks/#the-secrets';

	testedBy = 'turmiteSecretTest';

	properties: INodeProperties[] = [
		{
			displayName: 'Signing Secret',
			name: 'signingSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'For an endpoint: the secret that Turmite shows one time when you add the endpoint. For an IPN callback URL: the IPN secret in the project settings.',
		},
	];
}
