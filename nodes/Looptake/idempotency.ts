import { createHash } from 'crypto';
import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';

/**
 * The same for each try of one item in one execution, so that a retry does not pay twice. The body
 * is part of it, because an agent can start several jobs in one execution.
 */
export function idempotencyKey(
	context: IExecuteFunctions,
	item: number,
	path: string,
	body: IDataObject,
): string {
	const parts = [
		context.getInstanceId(),
		context.getWorkflow().id,
		context.getNode().id,
		context.getExecutionId(),
		context.getWorkflowDataProxy(item).$runIndex,
		item,
		path,
		body,
	];
	return `n8n-${createHash('sha256').update(JSON.stringify(parts)).digest('hex')}`;
}
