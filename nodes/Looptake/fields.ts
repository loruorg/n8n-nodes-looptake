import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

const MEDIA_HINT = 'A public URL, or the name of the input binary field with the file';

type Shown = INodeProperties['displayOptions'];

/** Shows a field only for these operations of a resource. */
const on = (resource: string, ...operation: string[]): Shown => ({
	show: { resource: [resource], operation },
});

const operations = (
	resource: string,
	options: INodePropertyOptions[],
	first = options[0].value as string,
): INodeProperties => ({
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [resource] } },
	options,
	default: first,
});

const model = (
	kind: 'Image' | 'Music' | 'Speech' | 'Video',
	displayOptions: Shown,
): INodeProperties => ({
	displayName: 'Model Name or ID',
	name: 'model',
	type: 'options',
	typeOptions: { loadOptionsMethod: `get${kind}Models` },
	default: '',
	required: true,
	description:
		'The models that your Looptake runs. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	displayOptions,
});

const prompt = (
	displayName: string,
	placeholder: string,
	displayOptions: Shown,
): INodeProperties => ({
	displayName,
	name: 'prompt',
	type: 'string',
	typeOptions: { rows: 4 },
	default: '',
	required: true,
	placeholder,
	displayOptions,
});

const aspectRatio = (displayOptions: Shown): INodeProperties => ({
	displayName: 'Aspect Ratio',
	name: 'aspectRatio',
	type: 'options',
	default: '9:16',
	options: ['1:1', '16:9', '3:4', '4:3', '4:5', '9:16'].map((value) => ({ name: value, value })),
	description: 'The model must offer it. Looptake says so when it does not.',
	displayOptions,
});

const video = on('video', 'generate');
const image = on('image', 'generate');
const caption = on('video', 'caption');
const production = on('production', 'create');

/** The operations that make files, and so can wait and download. */
const MAKES: Record<string, string[]> = {
	app: ['run'],
	audio: ['music', 'speech'],
	image: ['generate'],
	production: ['create', 'approve', 'get'],
	run: ['get'],
	video: ['caption', 'generate'],
};

const waitFields: INodeProperties[] = Object.entries(MAKES).flatMap(([resource, names]) => [
	{
		displayName: 'Wait for the Result',
		name: 'wait',
		type: 'boolean' as const,
		default: true,
		description:
			'Whether to wait until the files are ready. Off returns the ID at once, for the Looptake Trigger or a later Get.',
		displayOptions: on(resource, ...names),
	},
	{
		displayName: 'Download the Files',
		name: 'download',
		type: 'boolean' as const,
		default: true,
		description:
			'Whether to put each file in the binary field "data", so that the next node can send it on. A URL can expire.',
		displayOptions: { show: { resource: [resource], operation: names, wait: [true] } },
	},
]);

const draft: INodeProperties = {
	displayName: 'Draft',
	name: 'draft',
	type: 'boolean',
	default: false,
	description: 'Whether to use the lowest and cheapest quality of the model, to try a prompt',
};

const maxWait: INodeProperties = {
	displayName: 'Max Wait (Minutes)',
	name: 'maxWait',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 240 },
	default: 20,
	description: 'How long to wait for the result. The work goes on after it.',
};

const quality: INodeProperties = {
	displayName: 'Quality',
	name: 'tier',
	type: 'string',
	default: '',
	placeholder: 'e.g. 1080p',
	description: 'A resolution or quality that the model offers. Empty takes its default.',
};

const references: INodeProperties = {
	displayName: 'Reference Images',
	name: 'references',
	type: 'string',
	default: '',
	placeholder: 'e.g. data, https://example.com/bottle.jpg',
	description:
		'Pictures to keep, such as a face or a product: URLs or names of binary fields, with commas between them. The prompt can call them A, B and C.',
};

const seed: INodeProperties = {
	displayName: 'Seed',
	name: 'seed',
	type: 'number',
	default: 0,
	description: 'The same seed and prompt give a similar result, on a model that takes a seed',
};

const workspace: INodeProperties = {
	displayName: 'Workspace Name or ID',
	name: 'workspaceId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getWorkspaces' },
	default: '',
	description:
		'Where the files go. Empty takes the default workspace of the key. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

const options = (displayOptions: Shown, ...list: INodeProperties[]): INodeProperties => ({
	displayName: 'Options',
	name: 'options',
	type: 'collection',
	placeholder: 'Add Option',
	default: {},
	displayOptions,
	options: list,
});

export const fields: INodeProperties[] = [
	operations(
		'app',
		[
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many apps',
				description: 'List the one-click apps, with the inputs of each',
			},
			{
				name: 'Run',
				value: 'run',
				action: 'Run an app',
				description: 'Run a one-click app or an effect on your picture, clip or text',
			},
		],
		'run',
	),
	operations(
		'audio',
		[
			{
				name: 'Generate Music',
				value: 'music',
				action: 'Generate music',
				description: 'Make a track from a description',
			},
			{
				name: 'Generate Speech',
				value: 'speech',
				action: 'Generate speech',
				description: 'Speak a text',
			},
		],
		'speech',
	),
	operations('file', [
		{
			name: 'Upload',
			value: 'upload',
			action: 'Upload a file',
			description: 'Put a picture, a video or a recording in the asset library',
		},
	]),
	operations('image', [
		{
			name: 'Generate',
			value: 'generate',
			action: 'Generate an image',
			description: 'Make images from a prompt, also with reference pictures',
		},
	]),
	operations(
		'production',
		[
			{
				name: 'Approve Stage',
				value: 'approve',
				action: 'Approve a stage of a production',
				description: 'Approve the stage that waits, and go on to the next one',
			},
			{
				name: 'Create',
				value: 'create',
				action: 'Create a production',
				description:
					'Make a whole video from one idea: script, cast, shots, sound, edit and render',
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a production',
				description: 'Read a production, and its video when it is ready',
			},
		],
		'create',
	),
	operations('run', [
		{
			name: 'Get',
			value: 'get',
			action: 'Get a run',
			description: 'Read a run and its files by its ID',
		},
	]),
	operations(
		'video',
		[
			{
				name: 'Add Captions',
				value: 'caption',
				action: 'Add captions to a video',
				description: 'Transcribe a clip and burn in captions, timed to each word',
			},
			{
				name: 'Generate',
				value: 'generate',
				action: 'Generate a video',
				description: 'Make a clip from a prompt, also with a first and a last frame',
			},
		],
		'generate',
	),

	// Video
	model('Video', video),
	prompt('Prompt', 'e.g. A corgi in a yellow raincoat shakes off the rain, slow motion', video),
	{
		displayName: 'First Frame',
		name: 'firstFrame',
		type: 'string',
		default: '',
		placeholder: 'e.g. data',
		description: `The picture that the clip starts on. ${MEDIA_HINT}.`,
		displayOptions: video,
	},
	{
		displayName: 'Seconds',
		name: 'seconds',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 60 },
		default: 5,
		description: 'The length of the clip. The model must offer it.',
		displayOptions: video,
	},
	aspectRatio(video),
	{
		displayName: 'Sound',
		name: 'audio',
		type: 'boolean',
		default: true,
		description: 'Whether to make sound, on a model that can',
		displayOptions: video,
	},
	{
		displayName: 'Video',
		name: 'source',
		type: 'string',
		default: 'data',
		required: true,
		description: `The clip to caption, up to 5 minutes. ${MEDIA_HINT}.`,
		displayOptions: caption,
	},
	{
		displayName: 'Seconds',
		name: 'seconds',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 300 },
		default: 30,
		required: true,
		description: 'The length of the clip',
		displayOptions: caption,
	},
	{
		displayName: 'Style',
		name: 'captionStyle',
		type: 'options',
		default: 'highlight',
		options: [
			'bounce',
			'box',
			'glass',
			'gradient',
			'highlight',
			'minimal',
			'neon',
			'outline',
			'pop',
			'typewriter',
		].map((value) => ({ name: value[0].toUpperCase() + value.slice(1), value })),
		displayOptions: caption,
	},

	// Image
	model('Image', image),
	prompt('Prompt', 'e.g. A ceramic mug on a wet stone, soft morning light, product photo', image),
	aspectRatio(image),

	// Audio
	model('Speech', on('audio', 'speech')),
	prompt(
		'Text',
		'e.g. Fresh beans every morning, two blocks from the station.',
		on('audio', 'speech'),
	),
	model('Music', on('audio', 'music')),
	prompt(
		'Description',
		'e.g. Lo-fi hip hop, warm keys, vinyl crackle, no vocals',
		on('audio', 'music'),
	),

	// App
	{
		displayName: 'App Name or ID',
		name: 'appId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getApps' },
		default: '',
		required: true,
		description:
			'The apps and effects that your Looptake runs. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: on('app', 'run'),
	},
	{
		displayName: 'Inputs',
		name: 'inputs',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Input',
		default: {},
		description: 'What the app asks for, such as a photo, a clip or a text',
		displayOptions: on('app', 'run'),
		options: [
			{
				displayName: 'Input',
				name: 'input',
				values: [
					{
						displayName: 'Input Name or ID',
						name: 'key',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getAppInputs', loadOptionsDependsOn: ['appId'] },
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description: `The text or the choice. For a picture, a clip or a recording: ${MEDIA_HINT.toLowerCase()}.`,
					},
				],
			},
		],
	},

	// Production
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. The note in the dryer',
		displayOptions: production,
	},
	{
		displayName: 'Template Name or ID',
		name: 'template',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getTemplates' },
		default: '',
		required: true,
		description:
			'The kind of video, such as a micro-drama, a UGC ad or an explainer. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: production,
	},
	{
		displayName: 'Idea',
		name: 'idea',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		required: true,
		placeholder:
			'e.g. A night-shift nurse finds a note in a dryer at 3 a.m. It was meant for someone else.',
		displayOptions: production,
	},
	{
		displayName: 'Stop for Approval',
		name: 'gates',
		type: 'multiOptions',
		default: [],
		options: [
			{ name: 'Cast', value: 'cast' },
			{ name: 'Edit', value: 'edit' },
			{ name: 'Script', value: 'script' },
			{ name: 'Shots', value: 'shots' },
			{ name: 'Sound', value: 'sound' },
			{ name: 'Storyboard', value: 'storyboard' },
		],
		description:
			'The stages that wait for a person. The node then returns at the first one. Go on with Approve Stage.',
		displayOptions: production,
	},
	{
		displayName: 'Production ID',
		name: 'productionId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: on('production', 'approve', 'get'),
	},

	// Run
	{
		displayName: 'Run ID',
		name: 'runId',
		type: 'string',
		default: '',
		required: true,
		description: 'The runId of Generate, or of the Looptake Trigger',
		displayOptions: on('run', 'get'),
	},

	// File
	{
		displayName: 'Binary Field',
		name: 'binaryField',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input field with the file',
		displayOptions: on('file', 'upload'),
	},

	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: on('app', 'getAll'),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['app'], operation: ['getAll'], returnAll: [false] } },
	},

	...waitFields,

	options(
		video,
		draft,
		{
			displayName: 'Last Frame',
			name: 'lastFrame',
			type: 'string',
			default: '',
			description: `The picture that the clip ends on. ${MEDIA_HINT}.`,
		},
		maxWait,
		quality,
		references,
		seed,
		workspace,
	),
	options(
		caption,
		{ displayName: 'Accent Color', name: 'accent', type: 'color', default: '#FF4FA3' },
		maxWait,
		{
			displayName: 'Position',
			name: 'position',
			type: 'options',
			default: 'bottom',
			options: [
				{ name: 'Bottom', value: 'bottom' },
				{ name: 'Middle', value: 'middle' },
				{ name: 'Top', value: 'top' },
			],
		},
		{
			displayName: 'Size',
			name: 'size',
			type: 'options',
			default: 'm',
			options: [
				{ name: 'Large', value: 'l' },
				{ name: 'Medium', value: 'm' },
				{ name: 'Small', value: 's' },
			],
		},
		workspace,
	),
	options(
		image,
		draft,
		{
			displayName: 'Images',
			name: 'count',
			type: 'number',
			typeOptions: { minValue: 1, maxValue: 8 },
			default: 1,
			description: 'How many images to make',
		},
		maxWait,
		quality,
		references,
		seed,
		workspace,
	),
	options(
		on('audio', 'speech'),
		{
			displayName: 'Delivery',
			name: 'instructions',
			type: 'string',
			default: '',
			placeholder: 'e.g. Warm and unhurried',
			description: 'The tone and the pace, on a model that takes instructions',
		},
		maxWait,
		{
			displayName: 'Voice',
			name: 'voice',
			type: 'string',
			default: '',
			placeholder: 'e.g. sarah',
			description: 'A voice ID of the model. Empty takes its first voice.',
		},
		workspace,
	),
	options(on('audio', 'music'), maxWait, workspace),
	options(
		on('app', 'run'),
		{
			displayName: 'Clip Seconds',
			name: 'seconds',
			type: 'number',
			default: 5,
			description: 'The length of your clip, for an app that takes one',
		},
		draft,
		{
			displayName: 'I Have the Right to Use This Face',
			name: 'consent',
			type: 'boolean',
			default: false,
			description:
				'Whether you have the right to use the face, and will not impersonate or mislead anyone. An app with a face swap needs it.',
		},
		maxWait,
		workspace,
	),
	options(
		production,
		{
			displayName: 'Aspect Ratio',
			name: 'aspect',
			type: 'options',
			default: '9:16',
			options: ['1:1', '16:9', '4:5', '9:16'].map((value) => ({ name: value, value })),
			description: 'Empty takes the frame of the template',
		},
		draft,
		{
			displayName: 'Language',
			name: 'language',
			type: 'string',
			default: '',
			placeholder: 'e.g. en',
			description: 'The language of the lines, as a tag such as en, es or pt-BR',
		},
		maxWait,
		{
			displayName: 'Script',
			name: 'script',
			type: 'string',
			typeOptions: { rows: 4 },
			default: '',
			description: 'Your own script. Looptake keeps its words and splits it into scenes.',
		},
		{
			displayName: 'Seconds',
			name: 'seconds',
			type: 'number',
			default: 30,
			description: 'The length to aim for. The template has its own default.',
		},
		workspace,
	),
	options(on('production', 'approve', 'get'), maxWait),
	options(on('run', 'get'), maxWait),
	options(on('file', 'upload'), {
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		description: 'The name in the library. Empty takes the file name.',
	}),
];
