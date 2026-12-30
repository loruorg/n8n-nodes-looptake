// Runs the operations of the nodes in a running n8n against a real Looptake. See run.sh.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';

import { connect } from './n8n.mjs';

const url = process.argv[2];
const { LOOPTAKE_URL: baseUrl, LOOPTAKE_KEY: apiKey, PUBLIC_URL: publicUrl } = process.env;
const PARTS = (process.env.PARTS ?? 'lists media apps production trigger').split(' ');

const n8n = await connect(url);
const type = 'looptakeApi';
const { id: credentialId } = await n8n.credential(type, { apiKey, baseUrl });
const credentials = { [type]: { id: credentialId, name: 'Looptake' } };
const NODE = 'n8n-nodes-looptake.looptake';

async function options(methodName, currentNodeParameters = {}) {
	const nodeTypeAndVersion = { name: NODE, version: 1 };
	const body = { path: 'x', nodeTypeAndVersion, methodName, currentNodeParameters, credentials };
	return await n8n.call('POST', '/dynamic-node-parameters/options', body);
}

/** `fetch` gives up after 5 minutes without an answer, and a chain of jobs can take longer. */
const post = (address) =>
	new Promise((resolve, reject) => {
		const call = request(address, { method: 'POST' }, async (response) => {
			let text = '';
			for await (const chunk of response) text += chunk;
			resolve({ status: response.statusCode, text });
		});
		call.on('error', reject).end();
	});

/** Runs nodes in a row behind a webhook, and answers with the output items of the last one. */
async function run(label, ...nodes) {
	const path = randomUUID();
	const started = Date.now();
	await n8n.activate([
		{
			name: 'Webhook',
			type: 'n8n-nodes-base.webhook',
			typeVersion: 2,
			webhookId: path,
			parameters: {
				path,
				httpMethod: 'POST',
				responseMode: 'lastNode',
				responseData: 'allEntries',
			},
		},
		...nodes.map((parameters, i) => ({
			name: `Looptake ${i + 1}`,
			type: NODE,
			typeVersion: 1,
			credentials,
			parameters,
		})),
	]);
	let answer = await post(`${url}/webhook/${path}`);
	// n8n answers the activation before it registers the webhook.
	for (let tries = 0; answer.status === 404 && tries < 40; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 250));
		answer = await post(`${url}/webhook/${path}`);
	}
	if (answer.status !== 200) {
		const { results } = await n8n.call('GET', '/executions');
		const { data } = await n8n.call('GET', `/executions/${results[0].id}`);
		return { failed: `${answer.text} ${data}` };
	}
	const output = JSON.parse(answer.text);
	console.log(`ok: ${label} (${Math.round((Date.now() - started) / 1000)} s)`);
	return output;
}

const succeeded = (output) => (assert.ok(!output.failed, output.failed?.slice(-3000)), output);
const image = {
	resource: 'image',
	operation: 'generate',
	model: process.env.IMAGE_MODEL,
	prompt: 'A corgi in a yellow raincoat on a rainy pier, photo',
	aspectRatio: '9:16',
	options: { draft: true },
};

const tests = {
	async lists() {
		assert.equal((await n8n.testCredential(credentialId, type, { apiKey, baseUrl })).status, 'OK');
		const wrong = { apiKey: 'lt_live_no', baseUrl };
		assert.equal((await n8n.testCredential(credentialId, type, wrong)).status, 'Error');
		for (const [method, value] of [
			['getImageModels', process.env.IMAGE_MODEL],
			['getVideoModels', process.env.VIDEO_MODEL],
			['getSpeechModels', process.env.SPEECH_MODEL],
			['getTemplates', 'explainer'],
		]) {
			const list = await options(method);
			assert.ok(
				list.some((option) => option.value === value),
				`${method} has no ${value}: ${JSON.stringify(list).slice(0, 400)}`,
			);
		}
		assert.ok((await options('getMusicModels')).length > 0);
		assert.ok((await options('getWorkspaces')).length > 0);
		const [app] = await options('getApps');
		assert.ok((await options('getAppInputs', { appId: app.value })).length > 0);
		console.log('ok: credential and lists');
	},
	async media() {
		const speech = {
			resource: 'audio',
			operation: 'speech',
			model: process.env.SPEECH_MODEL,
			prompt: 'Fresh beans every morning, two blocks from the station.',
		};
		const video = {
			resource: 'video',
			operation: 'generate',
			model: process.env.VIDEO_MODEL,
			prompt: 'The corgi shakes off the rain',
			firstFrame: 'data',
			seconds: 4,
			aspectRatio: '9:16',
			options: { draft: true },
		};
		const caption = { resource: 'video', operation: 'caption', source: 'data', seconds: 4 };
		const [spoken, clip, refused] = await Promise.all([
			run('speech', speech),
			run('image, then video from its binary field, then captions', image, video, caption),
			run('a refused model', { ...image, model: 'vendor/none' }),
		]);
		assert.equal(succeeded(spoken)[0].kind, 'audio');
		assert.equal(succeeded(clip)[0].kind, 'video');
		assert.match(refused.failed, /is not in the catalog/);
		console.log('ok: a refusal shows the words of the API');
	},
	async apps() {
		const [first] = succeeded(
			await run('app list', { resource: 'app', operation: 'getAll', limit: 1 }),
		);
		assert.ok(first.inputs.length > 0);
		const [started] = succeeded(await run('image without the wait', { ...image, wait: false }));
		assert.ok(started.runId);
		const [read] = succeeded(
			await run('run get', { resource: 'run', operation: 'get', runId: started.runId }),
		);
		assert.equal(read.runId, started.runId);
	},
	async production() {
		const [made] = succeeded(
			await run('production, to the script', {
				resource: 'production',
				operation: 'create',
				title: 'The note in the dryer',
				template: 'explainer',
				idea: 'Why your phone dies in the cold, in 15 seconds.',
				gates: ['script'],
				options: { draft: true, seconds: 15 },
			}),
		);
		assert.equal(made.waitsFor, 'script', JSON.stringify(made).slice(0, 600));
		const get = { resource: 'production', operation: 'get', productionId: made.productionId };
		assert.equal(succeeded(await run('production get', get))[0].status, 'approval');
	},
	async trigger() {
		if (!publicUrl) return console.log('skipped: the trigger needs PUBLIC_URL');
		const path = randomUUID();
		const workflow = await n8n.activate([
			{
				name: 'Looptake Trigger',
				type: 'n8n-nodes-looptake.looptakeTrigger',
				typeVersion: 1,
				webhookId: path,
				credentials,
				parameters: { events: ['lab.item.finished'] },
			},
			{ name: 'End', type: 'n8n-nodes-base.noOp', typeVersion: 1 },
		]);
		const hooks = async () => {
			const headers = { authorization: `Bearer ${apiKey}` };
			const { data } = await (await fetch(`${baseUrl}/webhooks`, { headers })).json();
			return data.filter((hook) => hook.url.startsWith(publicUrl));
		};
		// n8n 3 answers the activation before the trigger is set up.
		let hook;
		for (let tries = 0; !hook && tries < 30; tries++) {
			[hook] = await hooks();
			if (!hook) await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		assert.ok(hook, 'the trigger made no webhook');
		const forged = await fetch(hook.url, { method: 'POST', body: '{}' });
		assert.equal(forged.status, 401);
		succeeded(await run('image for the trigger', image));
		for (let tries = 0; ; tries++) {
			const filter = encodeURIComponent(JSON.stringify({ workflowId: workflow.id }));
			const { results } = await n8n.call('GET', `/executions?filter=${filter}`);
			if (results.length > 0) break;
			assert.ok(tries < 60, `no execution: ${JSON.stringify(await hooks())}`);
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		console.log('ok: trigger starts, and refuses a forged delivery');
		const { versionId } = await n8n.call('GET', `/workflows/${workflow.id}`);
		(await n8n.call(
			'POST',
			`/workflows/${workflow.id}/deactivate`,
			{ versionId },
			{ allowFailure: true },
		)) ?? (await n8n.call('PATCH', `/workflows/${workflow.id}`, { active: false, versionId }));
		for (let tries = 0; (await hooks()).length > 0; tries++) {
			assert.ok(tries < 30, 'the webhook is still there');
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		console.log('ok: trigger removes its webhook');
	},
};

for (const part of PARTS) await tests[part]();
