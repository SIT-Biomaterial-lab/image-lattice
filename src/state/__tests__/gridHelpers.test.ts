import { buildMatrixFromLoaded, newPlaceholder } from "@/state/gridHelpers";
import type { CellItem } from "@/types/cell";

describe("newPlaceholder", () => {
	test("src を持たず、毎回異なる id を持つ", () => {
		const a = newPlaceholder();
		const b = newPlaceholder();
		expect(a.src).toBeUndefined();
		expect(a.id).not.toBe(b.id);
	});
});

describe("buildMatrixFromLoaded", () => {
	const img = (id: string): CellItem => ({
		id,
		src: `blob:${id}`,
		fileName: `${id}.png`,
		label: id,
		width: 10,
		height: 20,
	});

	test("rows x cols の行列を作り、行優先で並べる", () => {
		const m = buildMatrixFromLoaded([img("a"), img("b"), img("c")], 2, 2);
		expect(m).toHaveLength(2);
		expect(m.every((row) => row.length === 2)).toBe(true);
		expect(m[0][0]).toEqual(img("a"));
		expect(m[0][1]).toEqual(img("b"));
		expect(m[1][0]).toEqual(img("c"));
		expect(m[1][1].src).toBeUndefined();
	});

	test("入りきらない要素は切り捨てる", () => {
		const m = buildMatrixFromLoaded([img("a"), img("b"), img("c")], 1, 2);
		expect(m.flat().map((c) => c.id)).toEqual(["a", "b"]);
	});

	test("画像のないセルは id だけを引き継ぐ", () => {
		const m = buildMatrixFromLoaded(
			[{ id: "empty", label: "消える", fileName: "x.png" }],
			1,
			1,
		);
		expect(m[0][0]).toEqual({ id: "empty" });
	});

	test("id が欠けている要素には新しい id を振る", () => {
		const noId = { src: "blob:x" } as unknown as CellItem;
		const noIdEmpty = {} as unknown as CellItem;
		const m = buildMatrixFromLoaded([noId, noIdEmpty], 1, 2);
		expect(m[0][0].src).toBe("blob:x");
		expect(typeof m[0][0].id).toBe("string");
		expect(typeof m[0][1].id).toBe("string");
	});

	test("入力を破壊しない", () => {
		const a = img("a");
		const m = buildMatrixFromLoaded([a], 1, 1);
		expect(m[0][0]).not.toBe(a);
	});

	test("0 行のときは空の行列を返す", () => {
		expect(buildMatrixFromLoaded([img("a")], 0, 3)).toEqual([]);
	});
});
