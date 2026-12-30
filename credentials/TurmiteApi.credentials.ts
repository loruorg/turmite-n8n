import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class TurmiteApi implements ICredentialType {
	name = 'turmiteApi';

	displayName = 'Turmite API';

	icon: Icon = { light: 'file:../icons/turmite.svg', dark: 'file:../icons/turmite.dark.svg' };

	documentationUrl = 'https://turmite.com/docs/merchant-api/#authentication';

	properties: INodeProperties[] = [
		{
			displayName: 'Turmite URL',
			name: 'url',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. https://pay.example.com',
			description: 'The site URL of your Turmite server. It can have a path.',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. tm_...',
			description: 'In the Turmite dashboard, open the project and create a key under API keys',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { 'x-api-key': '={{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.url.trim().replace(/\\/+$/, "")}}',
			url: '/v1/currencies',
			disableFollowRedirect: true,
		},
		rules: [
			{
				// Another website can answer 200 too, but not with this field.
				type: 'responseSuccessBody',
				properties: {
					key: 'currencies',
					value: undefined,
					message: 'There is no Turmite server at this URL',
				},
			},
		],
	};
}
