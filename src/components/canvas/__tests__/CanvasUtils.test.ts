import { afterEach, describe, expect, test, vi } from "vitest";
import {
	calculateDimensions,
	initializeCanvas,
	loadImages,
} from "@/components/canvas/CanvasUtils";
import type { CellItem } from "@/types/cell";

const fakeImg = (w: number, h: number) =>
	({ naturalWidth: w, naturalHeight: h }) as HTMLImageElement;

describe("calculateDimensions", () => {
	test("列幅は列内の最大幅、行高は行内の最大高さになる", () => {
		const images = [fakeImg(100, 50), fakeImg(200, 80), fakeImg(300, 40), null];
		const cells: CellItem[] = [
			{ id: "a" },
			{ id: "b" },
			{ id: "c" },
			{ id: "d" },
		];
		const { colWidths, rowHeights } = calculateDimensions(
			images,
			2,
			2,
			cells,
			10,
			72,
			"overlay",
		);
		expect(colWidths).toEqual([300, 200]);
		expect(rowHeights).toEqual([80, 40]);
	});

	test("overlay ではラベルがあっても行高を増やさない", () => {
		const { rowHeights } = calculateDimensions(
			[fakeImg(100, 50)],
			1,
			1,
			[{ id: "a", label: "x" }],
			0,
			20,
			"overlay",
		);
		expect(rowHeights).toEqual([50]);
	});

	test.each(["above", "below"])(
		"%s ではラベルの分 (フォントサイズ + 6) だけ行高を増やす",
		(mode) => {
			const { rowHeights } = calculateDimensions(
				[fakeImg(100, 50), fakeImg(100, 60)],
				1,
				2,
				[{ id: "a", label: "x" }, { id: "b" }],
				0,
				20,
				mode,
			);
			// ラベルつきは 50 + 26 = 76、ラベルなしは 60。大きい方を採用
			expect(rowHeights).toEqual([76]);
		},
	);

	test("小数のフォントサイズは切り上げる", () => {
		const { rowHeights } = calculateDimensions(
			[fakeImg(10, 10)],
			1,
			1,
			[{ id: "a", label: "x" }],
			0,
			12.2,
			"below",
		);
		expect(rowHeights).toEqual([10 + 13 + 6]);
	});

	test("画像のないグリッドは幅も高さも 0", () => {
		const res = calculateDimensions(
			[null, null],
			1,
			2,
			[{ id: "a" }, { id: "b" }],
			10,
			72,
			"overlay",
		);
		expect(res).toEqual({ colWidths: [0, 0], rowHeights: [0] });
	});

	test.each([
		[0, 1],
		[1, 0],
		[-1, 2],
	])("rows=%i cols=%i は RangeError", (rows, cols) => {
		expect(() =>
			calculateDimensions([], rows, cols, [], 0, 10, "overlay"),
		).toThrow(RangeError);
	});
});

describe("initializeCanvas", () => {
	const original = HTMLCanvasElement.prototype.getContext;
	afterEach(() => {
		HTMLCanvasElement.prototype.getContext = original;
	});

	test("サイズを設定し、全面をクリアしてコンテキストを返す", () => {
		const clearRect = vi.fn();
		HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
			clearRect,
		})) as unknown as typeof original;
		const canvas = document.createElement("canvas");
		const ctx = initializeCanvas(canvas, 320, 240);
		expect(canvas.width).toBe(320);
		expect(canvas.height).toBe(240);
		expect(clearRect).toHaveBeenCalledWith(0, 0, 320, 240);
		expect(ctx).not.toBeNull();
	});

	test("0 以下のサイズは 1 に切り上げる", () => {
		HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
			clearRect: vi.fn(),
		})) as unknown as typeof original;
		const canvas = document.createElement("canvas");
		initializeCanvas(canvas, 0, -5);
		expect(canvas.width).toBe(1);
		expect(canvas.height).toBe(1);
	});

	test("コンテキストが取れなければ null を返す", () => {
		HTMLCanvasElement.prototype.getContext = vi.fn(
			() => null,
		) as unknown as typeof original;
		expect(initializeCanvas(document.createElement("canvas"), 10, 10)).toBe(
			null,
		);
	});
});

describe("loadImages", () => {
	const OriginalImage = globalThis.Image;
	afterEach(() => {
		globalThis.Image = OriginalImage;
	});

	test("src のあるセルだけ画像を作り、位置を保つ", async () => {
		const decode = vi.fn(() => Promise.resolve());
		class FakeImage {
			src = "";
			decode = decode;
		}
		globalThis.Image = FakeImage as unknown as typeof Image;
		const cells: CellItem[] = [
			{ id: "a", src: "blob:a" },
			{ id: "b" },
			{ id: "c", src: "blob:c" },
		];
		const images = await loadImages(cells, 2, 2);
		expect(images).toHaveLength(4);
		expect(images[0]?.src).toBe("blob:a");
		expect(images[1]).toBeNull();
		expect(images[2]?.src).toBe("blob:c");
		expect(images[3]).toBeNull();
		expect(decode).toHaveBeenCalledTimes(2);
	});

	test("rows x cols を超えるセルは無視する", async () => {
		class FakeImage {
			src = "";
			decode = () => Promise.resolve();
		}
		globalThis.Image = FakeImage as unknown as typeof Image;
		const cells: CellItem[] = [
			{ id: "a", src: "blob:a" },
			{ id: "b", src: "blob:b" },
		];
		const images = await loadImages(cells, 1, 1);
		expect(images).toHaveLength(1);
	});

	test("decode に失敗しても解決する", async () => {
		class FakeImage {
			src = "";
			decode = () => Promise.reject(new Error("bad"));
		}
		globalThis.Image = FakeImage as unknown as typeof Image;
		const images = await loadImages([{ id: "a", src: "blob:a" }], 1, 1);
		expect(images[0]).not.toBeNull();
	});

	test("decode がない環境では onload / onerror を待つ", async () => {
		class FakeImage {
			onload: (() => void) | null = null;
			onerror: (() => void) | null = null;
			private _src = "";
			get src() {
				return this._src;
			}
			set src(v: string) {
				this._src = v;
				setTimeout(() => {
					if (v.includes("bad")) this.onerror?.();
					else this.onload?.();
				}, 0);
			}
		}
		globalThis.Image = FakeImage as unknown as typeof Image;
		const images = await loadImages(
			[
				{ id: "a", src: "blob:ok" },
				{ id: "b", src: "blob:bad" },
			],
			1,
			2,
		);
		expect(images.filter(Boolean)).toHaveLength(2);
	});
});
