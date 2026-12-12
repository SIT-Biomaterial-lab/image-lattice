import { createStore } from "jotai";
import { toast } from "sonner";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { loadImageFile, revokeObjectUrlIfNeeded } from "@/lib/file";
import {
	cellAddressAtom,
	cellAddressFamilyAtom,
	cellFamilyAtom,
	cellsAtom,
	clearCellAtom,
	colsAtom,
	fontSizeAtom,
	gridMatrixAtom,
	handleFilesDropAtom,
	insertFilesAtIndexAtom,
	labelModeAtom,
	loadedCellsAtom,
	numberingStrategyAtom,
	previewCellsAtom,
	replaceCellsAtom,
	rowsAtom,
	updateCellAtom,
} from "@/state/gridAtoms";
import { MAX_ROWS } from "@/state/gridConstants";
import type { CellItem } from "@/types/cell";

vi.mock("@/lib/file", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/file")>();
	return {
		...actual,
		loadImageFile: vi.fn(),
		revokeObjectUrlIfNeeded: vi.fn(),
	};
});
vi.mock("sonner", () => ({
	toast: { warning: vi.fn(), error: vi.fn() },
}));

const mockedLoad = vi.mocked(loadImageFile);

const img = (id: string): CellItem => ({
	id,
	src: `blob:${id}`,
	fileName: `${id}.png`,
	label: id,
	width: 10,
	height: 10,
});
const empty = (id: string): CellItem => ({ id });
const file = (name: string) => new File(["x"], name, { type: "image/png" });

/** rows x cols のグリッドを、指定したセルで初期化した store を返す */
const storeWith = (matrix: CellItem[][]) => {
	const store = createStore();
	store.set(gridMatrixAtom, matrix);
	return store;
};
const ids = (store: ReturnType<typeof createStore>) =>
	store.get(cellsAtom).map((c) => (c.src ? c.id : "-"));

beforeEach(() => {
	localStorage.clear();
	vi.clearAllMocks();
	mockedLoad.mockImplementation(async (f: File) => ({
		src: `blob:${f.name}`,
		width: 100,
		height: 50,
		isObjectUrl: true,
	}));
});

describe("初期状態", () => {
	test("1 行 2 列の空のグリッドで始まる", () => {
		const store = createStore();
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(2);
		expect(store.get(cellsAtom).every((c) => !c.src)).toBe(true);
	});

	test("設定値の既定値", () => {
		const store = createStore();
		expect(store.get(fontSizeAtom)).toBe(72);
		expect(store.get(labelModeAtom)).toBe("overlay");
		expect(store.get(numberingStrategyAtom)).toBe("user");
	});
});

describe("セルの参照", () => {
	test("cellAddressFamilyAtom は id から行と列を引く", () => {
		const store = storeWith([
			[empty("a"), empty("b")],
			[empty("c"), empty("d")],
		]);
		expect(store.get(cellAddressFamilyAtom("a"))).toEqual({ row: 0, col: 0 });
		expect(store.get(cellAddressFamilyAtom("d"))).toEqual({ row: 1, col: 1 });
		expect(store.get(cellAddressFamilyAtom("missing"))).toEqual({
			row: -1,
			col: -1,
		});
	});

	test("cellAddressAtom は全セルの位置を行優先で返す", () => {
		const store = storeWith([[empty("a"), empty("b")], [empty("c")]]);
		expect(store.get(cellAddressAtom)).toEqual([
			{ id: "a", row: 0, col: 0 },
			{ id: "b", row: 0, col: 1 },
			{ id: "c", row: 1, col: 0 },
		]);
	});

	test("cellFamilyAtom で読み書きでき、id は書き換えられない", () => {
		const store = storeWith([[img("a"), empty("b")]]);
		expect(store.get(cellFamilyAtom("a"))?.label).toBe("a");
		store.set(cellFamilyAtom("a"), { label: "new", id: "hijack" });
		expect(store.get(cellFamilyAtom("a"))).toMatchObject({
			id: "a",
			label: "new",
			src: "blob:a",
		});
		expect(store.get(cellFamilyAtom("hijack"))).toBeUndefined();
	});

	test("存在しない id への書き込みは無視する", () => {
		const store = storeWith([[img("a")]]);
		const before = store.get(gridMatrixAtom);
		store.set(cellFamilyAtom("missing"), { label: "x" });
		expect(store.get(gridMatrixAtom)).toEqual(before);
	});

	test("loadedCellsAtom は画像のあるセルだけを順に返す", () => {
		const store = storeWith([
			[img("a"), empty("b")],
			[empty("c"), img("d")],
		]);
		expect(store.get(loadedCellsAtom).map((c) => c.id)).toEqual(["a", "d"]);
	});
});

describe("行数と列数の変更", () => {
	test("行を増やすと空のセルが足される", () => {
		const store = storeWith([[img("a"), img("b")]]);
		store.set(rowsAtom, { newRows: 3, expand: false });
		expect(store.get(rowsAtom)).toBe(3);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids(store)).toEqual(["a", "b", "-", "-", "-", "-"]);
	});

	test("行を減らすと入りきらない画像は捨てられる (expand: false)", () => {
		const store = storeWith([
			[img("a"), img("b")],
			[img("c"), img("d")],
		]);
		store.set(rowsAtom, { newRows: 1, expand: false });
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids(store)).toEqual(["a", "b"]);
	});

	test("行を減らしても expand: true なら列を広げて全画像を保つ", () => {
		const store = storeWith([
			[img("a"), img("b")],
			[img("c"), img("d")],
		]);
		store.set(rowsAtom, { newRows: 1, expand: true });
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(4);
		expect(ids(store)).toEqual(["a", "b", "c", "d"]);
	});

	test("列を減らすと入りきらない画像は捨てられる (expand: false)", () => {
		const store = storeWith([[img("a"), img("b"), img("c")]]);
		store.set(colsAtom, { newCols: 2, expand: false });
		expect(store.get(rowsAtom)).toBe(1);
		expect(ids(store)).toEqual(["a", "b"]);
	});

	test("列を減らしても expand: true なら行を増やして全画像を保つ", () => {
		const store = storeWith([[img("a"), img("b"), img("c")]]);
		store.set(colsAtom, { newCols: 2, expand: true });
		expect(store.get(rowsAtom)).toBe(2);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids(store)).toEqual(["a", "b", "c", "-"]);
	});

	test("expand しても上限 (MAX_ROWS) は超えない", () => {
		const many = Array.from({ length: 12 }).map((_, i) => img(`i${i}`));
		const store = storeWith([many]);
		store.set(colsAtom, { newCols: 1, expand: true });
		expect(store.get(rowsAtom)).toBe(MAX_ROWS);
		expect(store.get(cellsAtom)).toHaveLength(MAX_ROWS);
	});

	test("サイズ変更時、画像は前に詰められる", () => {
		const store = storeWith([[img("a"), empty("x"), img("b")]]);
		store.set(rowsAtom, { newRows: 2, expand: false });
		expect(ids(store)).toEqual(["a", "b", "-", "-", "-", "-"]);
	});

	test("サイズを変えても画像の id と内容は保たれる", () => {
		const store = storeWith([[img("a"), img("b")]]);
		store.set(colsAtom, { newCols: 3, expand: false });
		expect(store.get(cellsAtom)[1]).toEqual(img("b"));
	});
});

describe("replaceCellsAtom", () => {
	test("現在の行数と列数を保ったまま中身を入れ替える", () => {
		const store = storeWith([
			[empty("a"), empty("b")],
			[empty("c"), empty("d")],
		]);
		store.set(replaceCellsAtom, [img("x"), empty("y"), img("z")]);
		expect(store.get(rowsAtom)).toBe(2);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids(store)).toEqual(["x", "-", "z", "-"]);
		expect(store.get(cellsAtom)[1].id).toBe("y");
	});
});

describe("updateCellAtom", () => {
	test("通し番号で指定したセルを部分更新し、id は保つ", () => {
		const store = storeWith([
			[img("a"), img("b")],
			[img("c"), img("d")],
		]);
		store.set(updateCellAtom, {
			index: 3,
			item: { label: "updated", id: "hijack" },
		});
		expect(store.get(cellsAtom)[3]).toMatchObject({
			id: "d",
			label: "updated",
			src: "blob:d",
		});
		expect(store.get(cellsAtom)[0].label).toBe("a");
	});
});

describe("clearCellAtom", () => {
	test("セルを空に戻し、画像の URL を解放する", () => {
		const store = storeWith([[img("a"), img("b")]]);
		store.set(clearCellAtom, 1);
		expect(ids(store)).toEqual(["a", "-"]);
		expect(revokeObjectUrlIfNeeded).toHaveBeenCalledWith("blob:b");
		expect(store.get(cellsAtom)[1].id).not.toBe("b");
	});

	test("空のセルに対しては URL の解放を呼ばない", () => {
		const store = storeWith([[empty("a")]]);
		store.set(clearCellAtom, 0);
		expect(revokeObjectUrlIfNeeded).not.toHaveBeenCalled();
	});
});

describe("previewCellsAtom", () => {
	test("空のセルを飛ばして連番を振る", () => {
		const store = storeWith([[img("a"), empty("x"), img("b")]]);
		store.set(numberingStrategyAtom, "numeric");
		expect(store.get(previewCellsAtom).map((c) => c.label)).toEqual([
			"(1)",
			undefined,
			"(2)",
		]);
	});

	test("27 番目の画像は (aa) になる", () => {
		const many = Array.from({ length: 27 }).map((_, i) => img(`i${i}`));
		const store = storeWith([many]);
		store.set(numberingStrategyAtom, "alpha");
		const labels = store.get(previewCellsAtom).map((c) => c.label);
		expect(labels[25]).toBe("(z)");
		expect(labels[26]).toBe("(aa)");
		store.set(numberingStrategyAtom, "upper-alpha");
		expect(store.get(previewCellsAtom)[26].label).toBe("(AA)");
	});

	test("自動採番は元のラベルを書き換えない", () => {
		const store = storeWith([[img("a")]]);
		store.set(numberingStrategyAtom, "numeric");
		store.get(previewCellsAtom);
		expect(store.get(cellsAtom)[0].label).toBe("a");
	});
});

describe("insertFilesAtIndexAtom", () => {
	test("1 ファイルは指定したセルに入り、ラベルは拡張子なしのファイル名になる", async () => {
		const store = storeWith([[empty("a"), empty("b")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("photo.one.png")],
			index: 1,
		});
		expect(store.get(cellsAtom)[1]).toEqual({
			id: "b",
			src: "blob:photo.one.png",
			fileName: "photo.one.png",
			width: 100,
			height: 50,
			label: "photo.one",
		});
		expect(store.get(cellsAtom)[0].src).toBeUndefined();
	});

	test("1 ファイルは画像のあるセルも上書きする", async () => {
		const store = storeWith([[img("a"), empty("b")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("new.png")],
			index: 0,
		});
		expect(store.get(cellsAtom)[0]).toMatchObject({
			id: "a",
			src: "blob:new.png",
			label: "new",
		});
	});

	test("2 行目のセルにも正しく入る", async () => {
		const store = storeWith([
			[empty("a"), empty("b")],
			[empty("c"), empty("d")],
		]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("x.png")],
			index: 2,
		});
		expect(ids(store)).toEqual(["-", "-", "c", "-"]);
	});

	test("複数ファイルは空のセルに順に入り、行は増えない", async () => {
		const store = storeWith([[img("a"), empty("b"), empty("c")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("1.png"), file("2.png"), file("3.png")],
			index: 0,
		});
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
			"a.png",
			"1.png",
			"2.png",
		]);
		expect(mockedLoad).toHaveBeenCalledTimes(2);
	});

	test("空のセルがなければ複数ファイルは何もしない", async () => {
		const store = storeWith([[img("a"), img("b")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("1.png"), file("2.png")],
			index: 0,
		});
		expect(mockedLoad).not.toHaveBeenCalled();
		expect(ids(store)).toEqual(["a", "b"]);
	});

	test("ファイルが 0 個なら何もしない", async () => {
		const store = storeWith([[empty("a")]]);
		await store.set(insertFilesAtIndexAtom, { files: [], index: 0 });
		expect(mockedLoad).not.toHaveBeenCalled();
	});

	test("読み込みに失敗したファイルは飛ばし、他は続ける", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockedLoad.mockRejectedValueOnce(new Error("broken"));
		const store = storeWith([[empty("a"), empty("b")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("bad.png"), file("ok.png")],
			index: 0,
		});
		expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
			undefined,
			"ok.png",
		]);
		expect(spy).toHaveBeenCalled();
		spy.mockRestore();
	});

	test("1 ファイルの読み込み失敗でもセルは変わらない", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockedLoad.mockRejectedValueOnce(new Error("broken"));
		const store = storeWith([[empty("a")]]);
		await store.set(insertFilesAtIndexAtom, {
			files: [file("bad.png")],
			index: 0,
		});
		expect(store.get(cellsAtom)[0]).toEqual({ id: "a" });
		spy.mockRestore();
	});
});

describe("handleFilesDropAtom", () => {
	test("空のセルに順に入る", async () => {
		const store = storeWith([[empty("a"), img("b"), empty("c")]]);
		await store.set(handleFilesDropAtom, [file("1.png"), file("2.png")]);
		expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
			"1.png",
			"b.png",
			"2.png",
		]);
		expect(toast.warning).not.toHaveBeenCalled();
	});

	test("空きが足りなければ必要な分だけ行を増やす", async () => {
		const store = storeWith([[img("a"), empty("b")]]);
		await store.set(handleFilesDropAtom, [
			file("1.png"),
			file("2.png"),
			file("3.png"),
			file("4.png"),
		]);
		// 既存 1 + 新規 4 = 5 枚。2 列なので 3 行必要
		expect(store.get(rowsAtom)).toBe(3);
		expect(store.get(colsAtom)).toBe(2);
		expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
			"a.png",
			"1.png",
			"2.png",
			"3.png",
			"4.png",
			undefined,
		]);
	});

	test("最大行数を超える分は破棄し、件数を警告する", async () => {
		const store = storeWith([[empty("a")]]);
		const files = Array.from({ length: MAX_ROWS + 3 }).map((_, i) =>
			file(`${i}.png`),
		);
		await store.set(handleFilesDropAtom, files);
		expect(store.get(rowsAtom)).toBe(MAX_ROWS);
		expect(store.get(cellsAtom).every((c) => !!c.src)).toBe(true);
		expect(mockedLoad).toHaveBeenCalledTimes(MAX_ROWS);
		expect(toast.warning).toHaveBeenCalledTimes(1);
		expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain("3 個");
	});

	test("ファイルが 0 個なら何もしない", async () => {
		const store = storeWith([[empty("a")]]);
		await store.set(handleFilesDropAtom, []);
		expect(mockedLoad).not.toHaveBeenCalled();
		expect(store.get(rowsAtom)).toBe(1);
	});

	test("読み込みに失敗したファイルのセルは空のまま残る", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		mockedLoad.mockRejectedValueOnce(new Error("broken"));
		const store = storeWith([[empty("a"), empty("b")]]);
		await store.set(handleFilesDropAtom, [file("bad.png"), file("ok.png")]);
		expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
			undefined,
			"ok.png",
		]);
		spy.mockRestore();
	});
});
