import { NodeOperationError, type IDataObject, type IExecuteFunctions } from 'n8n-workflow';

import { request } from './api';

/** What the library takes, by file extension, for a binary field with no usable MIME type. */
const TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	mp4: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
	mp3: 'audio/mpeg',
	wav: 'audio/wav',
	m4a: 'audio/mp4',
};

const ALIASES: Record<string, string> = {
	'image/jpg': 'image/jpeg',
	'audio/mp3': 'audio/mpeg',
	'audio/x-wav': 'audio/wav',
	'audio/wave': 'audio/wav',
	'audio/x-m4a': 'audio/mp4',
	'audio/m4a': 'audio/mp4',
};

export const isUrl = (value: string): boolean => /^https?:\/\//i.test(value);

/** The URL of a media input: a URL stays as it is, and a binary field goes into the library. */
export async function mediaUrl(
	this: IExecuteFunctions,
	item: number,
	value: string,
): Promise<string> {
	const input = value.trim();
	if (isUrl(input)) return input;
	return (await uploadBinary.call(this, item, input)).url as string;
}

/** Puts one binary field of an item in the asset library, and answers with the asset. */
export async function uploadBinary(
	this: IExecuteFunctions,
	item: number,
	field: string,
	name?: string,
): Promise<IDataObject> {
	const binary = this.helpers.assertBinaryData(item, field);
	const bytes = await this.helpers.getBinaryDataBuffer(item, field);
	const extension = (binary.fileExtension ?? binary.fileName?.split('.').pop() ?? '').toLowerCase();
	const mime = binary.mimeType.split(';')[0].trim().toLowerCase();
	const known = Object.values(TYPES);
	const contentType = [ALIASES[mime] ?? mime, TYPES[extension]].find((type) =>
		known.includes(type),
	);
	if (!contentType) {
		throw new NodeOperationError(this.getNode(), `Looptake cannot use a ${mime} file`, {
			itemIndex: item,
			description:
				'Send PNG, JPEG or WebP pictures, MP4, MOV or WebM video, or MP3, WAV or M4A audio.',
		});
	}
	const upload = await request.call(this, 'POST', '/uploads', {
		body: {
			filename: binary.fileName ?? `${field}.${extension}`,
			contentType,
			bytes: bytes.length,
		},
	});
	// The storage takes no API key, so this request has no credential.
	await this.helpers.httpRequest({
		method: 'PUT',
		url: upload.uploadUrl as string,
		headers: upload.headers as IDataObject,
		body: bytes,
	});
	return await request.call(this, 'POST', `/uploads/${upload.assetId}/complete`, {
		body: name ? { name } : {},
	});
}

/** Downloads one result, so the next node can send it on after its URL expires. */
export async function download(
	this: IExecuteFunctions,
	url: string,
): ReturnType<IExecuteFunctions['helpers']['prepareBinaryData']> {
	const bytes = (await this.helpers.httpRequest({
		method: 'GET',
		url,
		encoding: 'arraybuffer',
	})) as ArrayBuffer;
	const fileName = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '') || 'looptake';
	return await this.helpers.prepareBinaryData(
		Buffer.from(bytes),
		fileName,
		TYPES[fileName.split('.').pop()?.toLowerCase() ?? ''],
	);
}
