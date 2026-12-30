import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { request, requestList } from './api';
import { idempotencyKey } from './idempotency';
import { isFinished, isResting, outputsOf, waitFor } from './jobs';
import { download, mediaUrl, uploadBinary } from './media';

/** Runs one operation for one input item. */
type Operation = (this: IExecuteFunctions, item: number) => Promise<INodeExecutionData[]>;

interface Options extends IDataObject {
	maxWait?: number;
	workspaceId?: string;
}

const DEFAULT_MAX_WAIT = 20;

const STAGES = ['script', 'cast', 'storyboard', 'shots', 'sound', 'edit', 'render', 'review'];

/** The transcriber that times each word, which the captions need. */
const CAPTION_TAG = 'timestamps';

export const OPERATIONS: Record<string, Record<string, Operation>> = {
	app: {
		async getAll(item) {
			const apps = await requestList.call(this, '/apps');
			const all = this.getNodeParameter('returnAll', item) as boolean;
			return json(all ? apps : apps.slice(0, this.getNodeParameter('limit', item) as number));
		},
		async run(item) {
			const appId = textOf(this, 'appId', item);
			const options = bodyOptionsOf(this, item);
			const plan = await create.call(this, item, `/apps/${encodeURIComponent(appId)}/runs`, {
				...options,
				inputs: await appInputs.call(this, item, appId),
			});
			if (!waits(this, item)) return json([plan]);
			const path = `/lab/chains/${plan.id}`;
			const done = await waitFor.call(this, item, path, plan, isFinished, maxWaitOf(this, item));
			const steps = done.steps as IDataObject[];
			const result = steps
				.map((step) => step.result as IDataObject | null)
				.filter(Boolean)
				.pop();
			if (done.status === 'failed' || !result) {
				throw new Error(String(done.error ?? 'The app made nothing'));
			}
			return await files.call(this, item, [{ ...result, planId: done.id, title: done.title }]);
		},
	},
	audio: {
		music: async function (item) {
			return await generate.call(this, item, 'music', {});
		},
		speech: async function (item) {
			return await generate.call(this, item, 'speech', {});
		},
	},
	file: {
		async upload(item) {
			const { name } = optionsOf(this, item);
			const field = textOf(this, 'binaryField', item);
			return json([await uploadBinary.call(this, item, field, name as string | undefined)]);
		},
	},
	image: {
		async generate(item) {
			return await generate.call(this, item, 'image', {
				aspectRatio: this.getNodeParameter('aspectRatio', item) as string,
			});
		},
	},
	production: {
		async approve(item) {
			const path = productionPath(this, item);
			const production = await request.call(this, 'GET', path);
			const stage = (production.stages as IDataObject[]).find(
				({ status }) => status === 'approval',
			);
			if (!stage) throw new Error('No stage of this production waits for approval');
			const next = await create.call(this, item, `${path}/stages/${stage.stage}/approve`, {});
			return await productionResult.call(this, item, path, next);
		},
		async create(item) {
			const options = bodyOptionsOf(this, item);
			const stops = this.getNodeParameter('gates', item, []) as string[];
			const production = await create.call(this, item, '/productions', {
				...options,
				title: textOf(this, 'title', item),
				template: textOf(this, 'template', item),
				idea: textOf(this, 'idea', item),
				gates: Object.fromEntries(
					STAGES.map((stage) => [stage, stops.includes(stage) ? 'approve' : 'auto']),
				),
			});
			const path = `/productions/${production.id}`;
			return await productionResult.call(this, item, path, production);
		},
		async get(item) {
			const path = productionPath(this, item);
			const production = await request.call(this, 'GET', path);
			return await productionResult.call(this, item, path, production);
		},
	},
	run: {
		async get(item) {
			const id = encodeURIComponent(textOf(this, 'runId', item));
			return await runResult.call(this, item, await request.call(this, 'GET', `/lab/runs/${id}`));
		},
	},
	video: {
		async caption(item) {
			const { accent, position, size, workspaceId } = optionsOf(this, item);
			const [transcriber] = (await models.call(this, 'transcription')).filter(({ tags }) =>
				(tags as string[]).includes(CAPTION_TAG),
			);
			if (!transcriber) throw new Error('This Looptake has no model that times each word');
			const run = await create.call(this, item, '/lab/runs', {
				kind: 'caption',
				models: [transcriber.id],
				sourceVideoUrl: await mediaUrl.call(this, item, textOf(this, 'source', item)),
				seconds: this.getNodeParameter('seconds', item) as number,
				captions: {
					style: this.getNodeParameter('captionStyle', item) as string,
					...(accent ? { accent } : {}),
					...(position ? { position } : {}),
					...(size ? { size } : {}),
				},
				...(workspaceId ? { workspaceId } : {}),
			});
			return await runResult.call(this, item, run);
		},
		async generate(item) {
			const firstFrame = textOf(this, 'firstFrame', item);
			return await generate.call(this, item, 'video', {
				aspectRatio: this.getNodeParameter('aspectRatio', item) as string,
				seconds: this.getNodeParameter('seconds', item) as number,
				// Left out when on, because a model without sound refuses the field.
				...(this.getNodeParameter('audio', item) ? {} : { audio: false }),
				...(firstFrame ? { firstFrame: await mediaUrl.call(this, item, firstFrame) } : {}),
			});
		},
	},
};

/** Starts a run of one model from the fields that image, video, speech and music share. */
async function generate(
	this: IExecuteFunctions,
	item: number,
	kind: string,
	fields: IDataObject,
): Promise<INodeExecutionData[]> {
	const { references, lastFrame, ...rest } = bodyOptionsOf(this, item);
	const pictures: string[] = [];
	for (const value of listOf(references)) pictures.push(await mediaUrl.call(this, item, value));
	const run = await create.call(this, item, '/lab/runs', {
		kind,
		models: [textOf(this, 'model', item)],
		prompt: textOf(this, 'prompt', item),
		...fields,
		...rest,
		...(pictures.length > 0 ? { references: pictures } : {}),
		...(lastFrame ? { lastFrame: await mediaUrl.call(this, item, String(lastFrame)) } : {}),
	});
	return await runResult.call(this, item, run);
}

async function runResult(
	this: IExecuteFunctions,
	item: number,
	run: IDataObject,
): Promise<INodeExecutionData[]> {
	if (!waits(this, item)) return json([{ runId: run.id, ...run }]);
	const path = `/lab/runs/${run.id}`;
	const done = await waitFor.call(this, item, path, run, isFinished, maxWaitOf(this, item));
	return await files.call(this, item, outputsOf(this, item, done));
}

/** The production, with its video when the render is there. */
async function productionResult(
	this: IExecuteFunctions,
	item: number,
	path: string,
	production: IDataObject,
): Promise<INodeExecutionData[]> {
	if (!waits(this, item)) return json([summary(production)]);
	const now = await waitFor.call(this, item, path, production, isResting, maxWaitOf(this, item));
	if (now.status === 'failed') {
		const failed = (now.stages as IDataObject[]).find(({ status }) => status === 'failed');
		throw new Error(String(failed?.error ?? `The ${failed?.stage ?? 'production'} stage failed`));
	}
	const rendered = (now.stages as IDataObject[]).some(
		({ stage, status }) => stage === 'render' && status === 'done',
	);
	if (!rendered) return json([summary(now)]);
	const video = await request.call(this, 'GET', `${path}/export`);
	delete video.project;
	return await files.call(this, item, [{ ...summary(now), ...video, url: video.videoUrl }]);
}

const summary = (production: IDataObject): IDataObject => ({
	productionId: production.id,
	title: production.title,
	status: production.status,
	waitsFor:
		(production.stages as IDataObject[]).find(({ status }) => status === 'approval')?.stage ?? null,
	stages: production.stages,
	script: production.script,
});

/** One output item for each file, with the file in the binary field `data` when it is wanted. */
async function files(
	this: IExecuteFunctions,
	item: number,
	results: IDataObject[],
): Promise<INodeExecutionData[]> {
	const wanted = this.getNodeParameter('download', item, false) as boolean;
	const output: INodeExecutionData[] = [];
	for (const result of results) {
		const url = result.url as string | undefined;
		output.push({
			json: result,
			...(wanted && url ? { binary: { data: await download.call(this, url) } } : {}),
		});
	}
	return output;
}

/** The inputs of an app. A picture, a clip or a recording from a binary field goes up first. */
async function appInputs(
	this: IExecuteFunctions,
	item: number,
	appId: string,
): Promise<IDataObject> {
	const { inputs } = await request.call(this, 'GET', `/apps/${encodeURIComponent(appId)}`);
	const kinds = new Map((inputs as IDataObject[]).map(({ key, kind }) => [key, kind]));
	const { input = [] } = this.getNodeParameter('inputs', item, {}) as {
		input?: Array<{ key: string; value: string }>;
	};
	const values: IDataObject = {};
	for (const { key, value } of input) {
		const isFile = !['choice', 'text', 'url', undefined].includes(kinds.get(key) as string);
		values[key] = isFile && value ? await mediaUrl.call(this, item, value) : value;
	}
	return values;
}

async function models(this: IExecuteFunctions, kind: string): Promise<IDataObject[]> {
	const { models: list } = await request.call(this, 'GET', '/models', {
		qs: { kind, available: true },
	});
	return list as IDataObject[];
}

async function create(
	this: IExecuteFunctions,
	item: number,
	path: string,
	body: IDataObject,
): Promise<IDataObject> {
	return await request.call(this, 'POST', path, {
		body,
		idempotencyKey: idempotencyKey(this, item, path, body),
	});
}

/** The chosen options, without the empty ones. */
function optionsOf(context: IExecuteFunctions, item: number): Options {
	const chosen = context.getNodeParameter('options', item, {}) as Options;
	return Object.fromEntries(
		Object.entries(chosen).filter(([, value]) => value !== '' && value !== false),
	);
}

/** The options that go into the request. */
function bodyOptionsOf(context: IExecuteFunctions, item: number): IDataObject {
	const options = optionsOf(context, item);
	delete options.maxWait;
	return options;
}

const maxWaitOf = (context: IExecuteFunctions, item: number): number =>
	optionsOf(context, item).maxWait ?? DEFAULT_MAX_WAIT;

const waits = (context: IExecuteFunctions, item: number): boolean =>
	context.getNodeParameter('wait', item, true) as boolean;

const textOf = (context: IExecuteFunctions, field: string, item: number): string =>
	String(context.getNodeParameter(field, item, '')).trim();

const productionPath = (context: IExecuteFunctions, item: number): string =>
	`/productions/${encodeURIComponent(textOf(context, 'productionId', item))}`;

const listOf = (value: unknown): string[] =>
	String(value ?? '')
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean);

const json = (results: IDataObject[]): INodeExecutionData[] =>
	results.map((result) => ({ json: result }));
