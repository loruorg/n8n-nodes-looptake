import {
	NodeApiError,
	type IDataObject,
	type IExecuteFunctions,
	type IHookFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type JsonObject,
} from 'n8n-workflow';

export type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

interface RequestParts {
	body?: IDataObject;
	qs?: IDataObject;
	/** The API replays its first answer when a create comes again with the same key. */
	idempotencyKey?: string;
}

/** Calls the API and answers with the `data` of its envelope. */
export async function request(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	{ body, qs, idempotencyKey }: RequestParts = {},
): Promise<IDataObject> {
	const { baseUrl } = await this.getCredentials<{ baseUrl: string }>('looptakeApi');
	try {
		const answer = (await this.helpers.httpRequestWithAuthentication.call(this, 'looptakeApi', {
			method,
			url: `${baseUrl.replace(/\/+$/, '')}${path}`,
			json: true,
			body,
			qs,
			headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
		})) as { data?: IDataObject } | undefined;
		if (answer?.data === undefined) {
			throw new Error('The API URL did not answer as Looptake does. It must end in /api/v1.');
		}
		return answer.data;
	} catch (error) {
		const failure = new NodeApiError(this.getNode(), error as JsonObject);
		const refused = refusal(error);
		if (refused) {
			// Set here, because n8n ignores the options for an error that it wrapped before.
			failure.message = refused.message;
			failure.description = `Error type: ${refused.type}`;
		}
		throw failure;
	}
}

/** Calls an endpoint that answers with a list. */
export async function requestList(this: Context, path: string): Promise<IDataObject[]> {
	return (await request.call(this, 'GET', path)) as unknown as IDataObject[];
}

/** The API's own words for a refusal: `{ error: { type, message } }`. */
function refusal(error: unknown): { type: string; message: string } | undefined {
	const { response, context } = error as {
		response?: { data?: unknown };
		context?: { data?: unknown };
	};
	const data = (response?.data ?? context?.data) as
		| { error?: { type?: unknown; message?: unknown } }
		| undefined;
	const { type, message } = data?.error ?? {};
	if (typeof message !== 'string' || !message) return undefined;
	return { type: typeof type === 'string' ? type : 'unknown', message };
}
