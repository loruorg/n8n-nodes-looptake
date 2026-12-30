import type { IDataObject, ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';

import { request, requestList } from './api';

type Load = (this: ILoadOptionsFunctions) => Promise<INodePropertyOptions[]>;

const choice = (
	{ id, name, ...rest }: IDataObject,
	about = rest.summary,
): INodePropertyOptions => ({
	name: String(name),
	value: String(id),
	...(about ? { description: String(about) } : {}),
});

const modelsOf = (kind: string): Load =>
	async function () {
		const qs = { kind, available: true };
		const { models } = await request.call(this, 'GET', '/models', { qs });
		return (models as IDataObject[]).map((model) => choice(model, String(model.lab)));
	};

export const loadOptions: Record<string, Load> = {
	getImageModels: modelsOf('image'),
	getMusicModels: modelsOf('music'),
	getSpeechModels: modelsOf('speech'),
	getVideoModels: modelsOf('video'),
	async getApps() {
		const [apps, effects] = await Promise.all([
			requestList.call(this, '/apps'),
			requestList.call(this, '/effects'),
		]);
		return [...apps, ...effects].map((app) => choice(app));
	},
	async getAppInputs() {
		const appId = this.getCurrentNodeParameter('appId') as string;
		if (!appId) return [];
		const { inputs } = await request.call(this, 'GET', `/apps/${encodeURIComponent(appId)}`);
		return (inputs as IDataObject[]).map(({ key, label, kind, hint, optional, options }) => ({
			name: `${String(label)} (${optional ? 'optional ' : ''}${String(kind)})`,
			value: String(key),
			description:
				((options ?? []) as IDataObject[]).map(({ value }) => String(value)).join(' | ') ||
				String(hint ?? ''),
		}));
	},
	async getTemplates() {
		return (await requestList.call(this, '/productions/templates')).map((template) =>
			choice(template),
		);
	},
	async getWorkspaces() {
		return (await requestList.call(this, '/workspaces'))
			.filter(({ archivedAt }) => !archivedAt)
			.map((workspace) => choice(workspace));
	},
};
