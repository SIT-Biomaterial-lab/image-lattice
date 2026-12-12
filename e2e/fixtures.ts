import { deflateSync } from "node:zlib";

export type RGB = [number, number, number];

export const RED: RGB = [255, 0, 0];
export const GREEN: RGB = [0, 160, 0];
export const BLUE: RGB = [0, 0, 255];
export const YELLOW: RGB = [255, 220, 0];

export type FilePayload = { name: string; mimeType: string; buffer: Buffer };

const crcTable = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(buf: Buffer): number {
	let c = 0xffffffff;
	for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length);
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([len, body, crc]);
}

/** 単色で塗りつぶした PNG を作る。バイナリをリポジトリに置かずに済ませるため。 */
export function solidPng(
	name: string,
	width: number,
	height: number,
	[r, g, b]: RGB,
): FilePayload {
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 2; // color type: RGB
	const row = Buffer.alloc(1 + width * 3);
	for (let x = 0; x < width; x++) {
		row[1 + x * 3] = r;
		row[2 + x * 3] = g;
		row[3 + x * 3] = b;
	}
	const raw = Buffer.concat(Array.from({ length: height }, () => row));
	const buffer = Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", ihdr),
		chunk("IDAT", deflateSync(raw)),
		chunk("IEND", Buffer.alloc(0)),
	]);
	return { name, mimeType: "image/png", buffer };
}

/** 単色で塗りつぶした無圧縮 8bit RGB の TIFF (リトルエンディアン) を作る。 */
export function solidTiff(
	name: string,
	width: number,
	height: number,
	[r, g, b]: RGB,
): FilePayload {
	const pixelBytes = width * height * 3;
	const entries: [tag: number, type: number, count: number, value: number][] = [
		[256, 3, 1, width], // ImageWidth
		[257, 3, 1, height], // ImageLength
		[258, 3, 3, 0], // BitsPerSample (オフセットは後で埋める)
		[259, 3, 1, 1], // Compression: none
		[262, 3, 1, 2], // PhotometricInterpretation: RGB
		[273, 4, 1, 0], // StripOffsets (後で埋める)
		[277, 3, 1, 3], // SamplesPerPixel
		[278, 3, 1, height], // RowsPerStrip
		[279, 4, 1, pixelBytes], // StripByteCounts
		[284, 3, 1, 1], // PlanarConfiguration: chunky
	];
	const ifdOffset = 8;
	const ifdSize = 2 + entries.length * 12 + 4;
	const bitsOffset = ifdOffset + ifdSize;
	const pixelOffset = bitsOffset + 6;
	const buffer = Buffer.alloc(pixelOffset + pixelBytes);

	buffer.write("II", 0, "ascii");
	buffer.writeUInt16LE(42, 2);
	buffer.writeUInt32LE(ifdOffset, 4);
	buffer.writeUInt16LE(entries.length, ifdOffset);
	entries.forEach(([tag, type, count, value], i) => {
		const at = ifdOffset + 2 + i * 12;
		buffer.writeUInt16LE(tag, at);
		buffer.writeUInt16LE(type, at + 2);
		buffer.writeUInt32LE(count, at + 4);
		const v = tag === 258 ? bitsOffset : tag === 273 ? pixelOffset : value;
		if (type === 3 && count === 1) buffer.writeUInt16LE(v, at + 8);
		else buffer.writeUInt32LE(v, at + 8);
	});
	for (let i = 0; i < 3; i++) buffer.writeUInt16LE(8, bitsOffset + i * 2);
	for (let i = 0; i < width * height; i++) {
		buffer[pixelOffset + i * 3] = r;
		buffer[pixelOffset + i * 3 + 1] = g;
		buffer[pixelOffset + i * 3 + 2] = b;
	}
	return { name, mimeType: "image/tiff", buffer };
}
