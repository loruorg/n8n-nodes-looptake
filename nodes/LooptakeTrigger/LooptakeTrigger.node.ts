import { randomUUID } from 'crypto';
import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

import { request, requestList } from '../Looptake/api';
import { isSignatureValid } from './signature';

/** What the trigger made in Looptake for one workflow. n8n keeps it with the workflow. */
interface Subscription {
	webhookId?: string;
	secret?: string;
	/** The newest deliveries, so that one that comes twice starts the workflow once. */
	seen?: string[];
}

const DELIVERIES_KEPT = 200;

export class LooptakeTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Looptake Trigger',
		name: 'looptakeTrigger',
		icon: { light: 'file:../../icons/looptake.svg', dark: 'file:../../icons/looptake.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when a video, an image or a post is ready',
		defaults: { name: 'Looptake Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'looptakeApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'looptake',
				rawBody: true,
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['lab.item.finished'],
				options: [
					{
						name: 'Credits Used',
						value: 'usage.threshold',
						description: 'The team used 80% or 100% of the credits of the period',
					},
					{
						name: 'File Ready',
						value: 'lab.item.finished',
						description: 'An image, a clip or a recording is ready',
					},
					{
						name: 'Post Failed',
						value: 'post.failed',
						description: 'A post reached no account',
					},
					{
						name: 'Post Published',
						value: 'post.published',
						description: 'A post reached one account or more',
					},
					{
						name: 'Video Rendered',
						value: 'content.ready',
						description: 'A video of a format, such as a slideshow or a talking head, is ready',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const own = memoryOf(this);
				const url = this.getNodeWebhookUrl('default');
				const wanted = [...(this.getNodeParameter('events') as string[])].sort().join();
				return (await webhooks(this)).some(
					(hook) =>
						hook.id === own.webhookId &&
						hook.url === url &&
						hook.status === 'active' &&
						[...(hook.events as string[])].sort().join() === wanted,
				);
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const own = memoryOf(this);
				const url = this.getNodeWebhookUrl('default') as string;
				// Looptake takes one webhook for each URL, and an old one here has a secret that is lost.
				for (const hook of await webhooks(this)) {
					if (hook.url === url) await request.call(this, 'DELETE', `/webhooks/${hook.id}`);
				}
				const hook = await request.call(this, 'POST', '/webhooks', {
					body: { url, events: this.getNodeParameter('events') as string[] },
					idempotencyKey: randomUUID(),
				});
				Object.assign(own, { webhookId: hook.id, secret: hook.secret, seen: [] });
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const own = memoryOf(this);
				// What a person already removed in Looptake is no failure.
				if ((await webhooks(this)).some(({ id }) => id === own.webhookId)) {
					await request.call(this, 'DELETE', `/webhooks/${own.webhookId}`);
				}
				delete own.webhookId;
				delete own.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const incoming = this.getRequestObject();
		const answer = (status: number, body: IDataObject): IWebhookResponseData => {
			this.getResponseObject().status(status).json(body);
			return { noWebhookResponse: true };
		};

		const own = memoryOf(this);
		if (!incoming.rawBody) await incoming.readRawBody();
		const signature = String(incoming.headers['looptake-signature'] ?? '');
		if (!isSignatureValid(incoming.rawBody, signature, own.secret ?? '')) {
			return answer(401, { ok: false, error: 'The signature is not valid.' });
		}

		const { id, event, createdAt, data } = this.getBodyData() as {
			id: string;
			event: string;
			createdAt: string;
			data: IDataObject;
		};
		const seen = own.seen ?? [];
		if (seen.includes(id)) return answer(200, { ok: true });
		own.seen = [...seen, id].slice(-DELIVERIES_KEPT);
		return {
			...answer(200, { ok: true }),
			workflowData: [this.helpers.returnJsonArray({ event, createdAt, ...data })],
		};
	}
}

const memoryOf = (context: IHookFunctions | IWebhookFunctions): Subscription =>
	context.getWorkflowStaticData('node') as Subscription;

const webhooks = async (context: IHookFunctions): Promise<IDataObject[]> =>
	await requestList.call(context, '/webhooks');
