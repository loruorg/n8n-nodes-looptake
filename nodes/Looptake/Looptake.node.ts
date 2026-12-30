import {
	NodeConnectionTypes,
	NodeOperationError,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';

import { fields } from './fields';
import { OPERATIONS } from './operations';
import { loadOptions } from './options';

export class Looptake implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Looptake',
		name: 'looptake',
		icon: { light: 'file:../../icons/looptake.svg', dark: 'file:../../icons/looptake.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Make videos, images, speech and music with an open-source AI video studio',
		defaults: { name: 'Looptake' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'looptakeApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'App', value: 'app', description: 'One-click apps and effects' },
					{ name: 'Audio', value: 'audio', description: 'Speech and music' },
					{ name: 'File', value: 'file', description: 'The asset library' },
					{ name: 'Image', value: 'image' },
					{ name: 'Production', value: 'production', description: 'A whole video from one idea' },
					{ name: 'Run', value: 'run', description: 'A generation that you started before' },
					{ name: 'Video', value: 'video' },
				],
				default: 'video',
			},
			...fields,
		],
	};

	methods = { loadOptions };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const run = OPERATIONS[resource][operation];

		const output: INodeExecutionData[] = [];
		for (let item = 0; item < this.getInputData().length; item++) {
			try {
				const results = await run.call(this, item);
				output.push(...results.map((result) => ({ ...result, pairedItem: { item } })));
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
