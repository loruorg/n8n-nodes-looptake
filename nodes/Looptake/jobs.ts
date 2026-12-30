import { NodeOperationError, sleep, type IDataObject, type IExecuteFunctions } from 'n8n-workflow';

import { request } from './api';

const FIRST_PAUSE_MS = 2000;
const LONGEST_PAUSE_MS = 15_000;

/** Reads a job until `isDone`, or until the time is over. The pause grows with each read. */
export async function waitFor(
	this: IExecuteFunctions,
	item: number,
	path: string,
	job: IDataObject,
	isDone: (job: IDataObject) => boolean,
	maxMinutes: number,
): Promise<IDataObject> {
	const deadline = Date.now() + maxMinutes * 60_000;
	let current = job;
	let pause = FIRST_PAUSE_MS;
	while (!isDone(current)) {
		if (Date.now() + pause > deadline) {
			throw new NodeOperationError(
				this.getNode(),
				`Looptake still works on this after ${maxMinutes} minutes`,
				{
					itemIndex: item,
					description: `It goes on. Read it later by its ID ${String(current.id)}, or raise Max Wait under Options.`,
				},
			);
		}
		await sleep(pause);
		pause = Math.min(pause * 1.5, LONGEST_PAUSE_MS);
		current = await request.call(this, 'GET', path);
	}
	return current;
}

export const isFinished = ({ status }: IDataObject): boolean =>
	status === 'succeeded' || status === 'failed';

/** Done, failed, or a stage waits for a person. */
export const isResting = ({ status }: IDataObject): boolean => status !== 'running';

/** One entry for each file that a run made. Fails with the provider's words when nothing came out. */
export function outputsOf(
	context: IExecuteFunctions,
	item: number,
	run: IDataObject,
): IDataObject[] {
	const takes = (run.items ?? []) as IDataObject[];
	const files = takes.flatMap((take) =>
		((take.outputs ?? []) as IDataObject[]).map((output) => ({
			...output,
			runId: run.id,
			itemId: take.id,
			model: take.model,
			...(take.transcript ? { transcript: take.transcript } : {}),
		})),
	);
	if (files.length > 0) return files;
	const reasons = takes.map(
		({ model, error }) => `${String(model)}: ${String(error ?? 'no result')}`,
	);
	throw new NodeOperationError(context.getNode(), reasons.join('\n') || 'The run made nothing', {
		itemIndex: item,
		description: 'A failed run uses no credits.',
	});
}
