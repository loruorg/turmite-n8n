import { NodeOperationError, type IDataObject, type IExecuteFunctions } from 'n8n-workflow';

import { toAmount } from './values';

/** Runs one operation for one input item. An array becomes one output item for each entry. */
export type Operation = (
	context: IExecuteFunctions,
	item: number,
) => Promise<IDataObject | IDataObject[]>;

/** The text of a field, without spaces around it. */
export function text(context: IExecuteFunctions, field: string, item: number): string {
	return String(context.getNodeParameter(field, item, '', { extractValue: true }) ?? '').trim();
}

export function currencyCode(context: IExecuteFunctions, field: string, item: number): string {
	return text(context, field, item).toLowerCase();
}

/** An ID as a path segment. */
export function numericId(
	context: IExecuteFunctions,
	field: string,
	label: string,
	item: number,
): string {
	const id = text(context, field, item);
	if (!/^\d+$/.test(id)) {
		throw new NodeOperationError(context.getNode(), `'${label}' must have only digits`, {
			itemIndex: item,
			description: 'Use the ID from Turmite, for example 5077125051.',
		});
	}
	return id;
}

export function amount(
	context: IExecuteFunctions,
	value: unknown,
	label: string,
	item: number,
): string {
	const result = toAmount(value);
	if (result === null) {
		throw new NodeOperationError(context.getNode(), `'${label}' must be a number above 0`, {
			itemIndex: item,
			description: 'Use digits and a point for decimals, for example 49.90.',
		});
	}
	return result;
}

/** The limit of a list operation, or no limit. */
export function limitOf(context: IExecuteFunctions, item: number): number {
	const all = context.getNodeParameter('returnAll', item) as boolean;
	return all ? Infinity : (context.getNodeParameter('limit', item) as number);
}

export function simplified(context: IExecuteFunctions, item: number): boolean {
	return context.getNodeParameter('simplify', item) as boolean;
}
