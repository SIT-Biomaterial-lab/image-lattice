import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	loadImageFile,
	loadTiffFileToDataURL,
	revokeObjectUrlIfNeeded,
	stripExt,
} from "@/lib/file";

const utifMock = vi.hoisted(() => ({
	decode: vi.fn(),
	decodeImages: vi.fn(),
	toRGBA8: vi.fn(),
}));
vi.mock("utif", () => utifMock);

describe("stripExt", () => {
	test("最後の拡張子だけを取り除く", () => {
		expect(stripExt("photo.png")).toBe("photo");
		expect(stripExt("a.b.tiff")).toBe("a.b");
		expect(stripExt("日本語 のファイル.JPG")).toBe("日本語 のファイル");
	});

	test("拡張子がなければそのまま返す", () => {
		expect(stripExt("noext")).toBe("noext");
		expect(stripExt("")).toBe("");
	});
});

describe("revokeObjectUrlIfNeeded", () => {
	const original = URL.revokeObjectURL;
	beforeEach(() => {
		URL.revokeObjectURL = vi.fn();
	});
	afterEach(() => {
		URL.revokeObjectURL = original;
	});

	test("blob URL だけを解放する", () => {
		revokeObjectUrlIfNeeded("blob:http://localhost/abc");
		expect(URL.revokeObjectURL).toHaveBeenCalledWith(
			"blob:http://localhost/abc",
		);
	});

	test("data URL や undefined では何もしない", () => {
		revokeObjectUrlIfNeeded("data:image/png;base64,AAAA");
		revokeObjectUrlIfNeeded(undefined);
		revokeObjectUrlIfNeeded("");
		expect(URL.revokeObjectURL).not.toHaveBeenCalled();
	});

	test("解放に失敗しても例外を投げない", () => {
		URL.revokeObjectURL = vi.fn(() => {
			throw new Error("boom");
		});
		expect(() => revokeObjectUrlIfNeeded("blob:x")).not.toThrow();
	});
});

describe("loadImageFile (通常の画像)", () => {
	const originalCreate = URL.createObjectURL;
	const OriginalImage = globalThis.Image;

	type FakeImageOptions = {
		naturalWidth?: number;
		naturalHeight?: number;
		decode?: "resolve" | "reject" | "none";
		fire?: "load" | "error";
	};

	const installImage = (opts: FakeImageOptions) => {
		class FakeImage {
			naturalWidth = opts.naturalWidth ?? 0;
			naturalHeight = opts.naturalHeight ?? 0;
			onload: (() => void) | null = null;
			onerror: (() => void) | null = null;
			decode?: () => Promise<void>;
			private _src = "";
			constructor() {
				if (opts.decode === "resolve") this.decode = () => Promise.resolve();
				if (opts.decode === "reject")
					this.decode = () => Promise.reject(new Error("decode failed"));
			}
			get src() {
				return this._src;
			}
			set src(v: string) {
				this._src = v;
				if (opts.fire) {
					setTimeout(() => {
						if (opts.fire === "load") this.onload?.();
						else this.onerror?.();
					}, 0);
				}
			}
		}
		globalThis.Image = FakeImage as unknown as typeof Image;
	};

	beforeEach(() => {
		URL.createObjectURL = vi.fn(() => "blob:mock-url");
	});
	afterEach(() => {
		URL.createObjectURL = originalCreate;
		globalThis.Image = OriginalImage;
	});

	test("object URL と画像の実寸を返す", async () => {
		installImage({ naturalWidth: 640, naturalHeight: 480, decode: "resolve" });
		const file = new File(["x"], "a.png", { type: "image/png" });
		const res = await loadImageFile(file);
		expect(URL.createObjectURL).toHaveBeenCalledWith(file);
		expect(res).toEqual({
			src: "blob:mock-url",
			width: 640,
			height: 480,
			isObjectUrl: true,
		});
	});

	test("decode に失敗しても落ちず、寸法 0 で返す", async () => {
		installImage({ decode: "reject" });
		const res = await loadImageFile(
			new File(["x"], "broken.png", { type: "image/png" }),
		);
		expect(res).toEqual({
			src: "blob:mock-url",
			width: 0,
			height: 0,
			isObjectUrl: true,
		});
	});

	test("decode がない環境では onload を待つ", async () => {
		installImage({
			naturalWidth: 3,
			naturalHeight: 4,
			decode: "none",
			fire: "load",
		});
		const res = await loadImageFile(new File(["x"], "a.jpg"));
		expect(res.width).toBe(3);
		expect(res.height).toBe(4);
	});

	test("decode がない環境で onerror になっても解決する", async () => {
		installImage({ decode: "none", fire: "error" });
		const res = await loadImageFile(new File(["x"], "a.jpg"));
		expect(res.width).toBe(0);
		expect(res.isObjectUrl).toBe(true);
	});
});

describe("TIFF の読み込み", () => {
	const originalGetContext = HTMLCanvasElement.prototype.getContext;
	const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;
	const originalCreate = URL.createObjectURL;
	const OriginalImageData = globalThis.ImageData;
	const putImageData = vi.fn();

	class FakeImageData {
		constructor(
			public data: Uint8ClampedArray,
			public width: number,
			public height: number,
		) {}
	}

	beforeEach(() => {
		utifMock.decode.mockReset().mockReturnValue([{ width: 2, height: 3 }]);
		utifMock.decodeImages.mockReset();
		utifMock.toRGBA8.mockReset().mockReturnValue(new Uint8Array(2 * 3 * 4));
		putImageData.mockReset();
		globalThis.ImageData = FakeImageData as unknown as typeof ImageData;
		HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
			putImageData,
		})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.toDataURL = vi.fn(
			() => "data:image/png;base64,TIFF",
		);
		URL.createObjectURL = vi.fn(() => "blob:should-not-be-used");
	});
	afterEach(() => {
		HTMLCanvasElement.prototype.getContext = originalGetContext;
		HTMLCanvasElement.prototype.toDataURL = originalToDataURL;
		URL.createObjectURL = originalCreate;
		globalThis.ImageData = OriginalImageData;
	});

	const tiffFile = (name: string, type = "") => {
		const file = new File([new Uint8Array([1, 2, 3])], name, { type });
		// jsdom の File は arrayBuffer を持たない場合があるので補う
		Object.defineProperty(file, "arrayBuffer", {
			value: async () => new Uint8Array([1, 2, 3]).buffer,
		});
		return file;
	};

	test("デコードした画素を canvas に描き、data URL を返す", async () => {
		const res = await loadTiffFileToDataURL(tiffFile("scan.tif"));
		expect(res).toEqual({
			src: "data:image/png;base64,TIFF",
			width: 2,
			height: 3,
		});
		expect(utifMock.decodeImages).toHaveBeenCalledTimes(1);
		expect(putImageData).toHaveBeenCalledTimes(1);
		const [imageData, x, y] = putImageData.mock.calls[0];
		expect(imageData.width).toBe(2);
		expect(imageData.height).toBe(3);
		expect(imageData.data).toHaveLength(24);
		expect([x, y]).toEqual([0, 0]);
	});

	test("canvas のコンテキストが取れなければエラーにする", async () => {
		HTMLCanvasElement.prototype.getContext = vi.fn(
			() => null,
		) as unknown as typeof HTMLCanvasElement.prototype.getContext;
		await expect(loadTiffFileToDataURL(tiffFile("scan.tif"))).rejects.toThrow(
			"Could not get canvas context",
		);
	});

	test.each([
		["scan.tif", ""],
		["SCAN.TIFF", ""],
		["noext", "image/tiff"],
	])("loadImageFile は %s (type=%s) を TIFF として扱う", async (name, type) => {
		const res = await loadImageFile(tiffFile(name, type));
		expect(res).toEqual({
			src: "data:image/png;base64,TIFF",
			width: 2,
			height: 3,
			isObjectUrl: false,
		});
		expect(URL.createObjectURL).not.toHaveBeenCalled();
	});
});
