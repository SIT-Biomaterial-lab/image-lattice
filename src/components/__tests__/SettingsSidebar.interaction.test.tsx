import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import SettingsSidebar from "@/components/SettingsSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import {
	cellsAtom,
	colsAtom,
	fontSizeAtom,
	gapAtom,
	gridMatrixAtom,
	labelModeAtom,
	numberingStrategyAtom,
	rowsAtom,
} from "@/state/gridAtoms";
import type { CellItem } from "@/types/cell";

vi.mock("sonner", () => ({
	toast: { error: vi.fn(), warning: vi.fn() },
}));

// Radix の Select が使う API で jsdom にないものを補う
beforeAll(() => {
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.setPointerCapture ??= () => {};
	Element.prototype.releasePointerCapture ??= () => {};
	Element.prototype.scrollIntoView ??= () => {};
});

const img = (id: string): CellItem => ({
	id,
	src: `data:image/png;base64,${id}`,
	fileName: `${id}.png`,
	label: id,
});
const empty = (id: string): CellItem => ({ id });

const setup = (matrix?: CellItem[][]) => {
	const store = createStore();
	if (matrix) store.set(gridMatrixAtom, matrix);
	render(
		<Provider store={store}>
			<SidebarProvider>
				<SettingsSidebar />
			</SidebarProvider>
		</Provider>,
	);
	const commit = (label: string, value: string) => {
		const input = screen.getByLabelText(label);
		fireEvent.change(input, { target: { value } });
		fireEvent.blur(input);
	};
	const ids = () => store.get(cellsAtom).map((c) => (c.src ? c.id : "-"));
	return { store, commit, ids };
};

beforeEach(() => {
	localStorage.clear();
	vi.clearAllMocks();
});

describe("SettingsSidebar の数値入力", () => {
	test("現在の設定値を表示する", () => {
		setup([
			[empty("a"), empty("b"), empty("c")],
			[empty("d"), empty("e"), empty("f")],
		]);
		expect(screen.getByLabelText("行数:")).toHaveValue(2);
		expect(screen.getByLabelText("列数:")).toHaveValue(3);
		expect(screen.getByLabelText("間隔:")).toHaveValue(10);
		expect(screen.getByLabelText("文字サイズ:")).toHaveValue(72);
	});

	test("行数と列数を変えるとグリッドの大きさが変わる", () => {
		const { store, commit } = setup();
		commit("行数:", "3");
		commit("列数:", "4");
		expect(store.get(rowsAtom)).toBe(3);
		expect(store.get(colsAtom)).toBe(4);
		expect(store.get(cellsAtom)).toHaveLength(12);
	});

	test("行数は 1 から 10 の範囲に丸められる", () => {
		const { store, commit } = setup();
		commit("行数:", "11");
		expect(store.get(rowsAtom)).toBe(10);
		commit("行数:", "0");
		expect(store.get(rowsAtom)).toBe(1);
	});

	test("間隔と文字サイズ を変えると設定に反映される", () => {
		const { store, commit } = setup();
		commit("間隔:", "25");
		commit("文字サイズ:", "36");
		expect(store.get(gapAtom)).toBe(25);
		expect(store.get(fontSizeAtom)).toBe(36);
	});

	test("間隔と文字サイズ は 0 を許す", () => {
		const { store, commit } = setup();
		commit("間隔:", "0");
		commit("文字サイズ:", "0");
		expect(store.get(gapAtom)).toBe(0);
		expect(store.get(fontSizeAtom)).toBe(0);
	});

	test("設定は localStorage に保存される", () => {
		const { commit } = setup();
		commit("間隔:", "25");
		expect(localStorage.getItem("gap")).toBe("25");
	});
});

describe("SettingsSidebar の確認ダイアログ", () => {
	const twoByTwo = () =>
		setup([
			[img("a"), img("b")],
			[img("c"), img("d")],
		]);

	test("画像が消えない変更では確認を出さない", () => {
		const { store, commit } = setup([
			[img("a"), img("b")],
			[empty("c"), empty("d")],
		]);
		commit("行数:", "1");
		expect(screen.queryByText("グリッドの変更を確認")).toBeNull();
		expect(store.get(rowsAtom)).toBe(1);
	});

	test("画像が消える変更では、消える枚数を示して確認する", () => {
		const { store, commit } = twoByTwo();
		commit("行数:", "1");
		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("グリッドの変更を確認")).toBeVisible();
		expect(within(dialog).getByText("2")).toBeInTheDocument();
		expect(dialog).toHaveTextContent("列を拡張し、画像を保持します");
		// 答えるまではグリッドを変えない
		expect(store.get(rowsAtom)).toBe(2);
	});

	test("「削除」で入りきらない画像を捨てて適用する", () => {
		const { store, commit, ids } = twoByTwo();
		commit("行数:", "1");
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids()).toEqual(["a", "b"]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("「画像を保持」で列を広げて全画像を残す", () => {
		const { store, commit, ids } = twoByTwo();
		commit("行数:", "1");
		fireEvent.click(screen.getByRole("button", { name: "画像を保持" }));
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(4);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("「キャンセル」で何も変えず、入力欄を元の値に戻す", () => {
		const { store, commit, ids } = twoByTwo();
		commit("行数:", "1");
		fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
		expect(store.get(rowsAtom)).toBe(2);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.getByLabelText("行数:")).toHaveValue(2);
	});

	test("Esc で閉じてもキャンセルと同じ扱いになる", async () => {
		const user = userEvent.setup();
		const { store, commit } = twoByTwo();
		commit("行数:", "1");
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(store.get(rowsAtom)).toBe(2);
		expect(screen.getByLabelText("行数:")).toHaveValue(2);
	});

	test("列を減らすときは行を拡張する案内になり、保持すると行が増える", () => {
		const { store, commit, ids } = twoByTwo();
		commit("列数:", "1");
		const dialog = screen.getByRole("dialog");
		expect(dialog).toHaveTextContent("行を拡張し、画像を保持します");
		fireEvent.click(screen.getByRole("button", { name: "画像を保持" }));
		expect(store.get(colsAtom)).toBe(1);
		expect(store.get(rowsAtom)).toBe(4);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
	});

	test("列の変更をキャンセルすると 列数の入力欄が元に戻る", () => {
		const { store, commit } = twoByTwo();
		commit("列数:", "1");
		fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
		expect(store.get(colsAtom)).toBe(2);
		expect(screen.getByLabelText("列数:")).toHaveValue(2);
	});
});

describe("SettingsSidebar の選択項目", () => {
	test("種類を変えると採番方法が変わる", async () => {
		const user = userEvent.setup();
		const { store } = setup();
		await user.click(screen.getByLabelText("種類:"));
		await user.click(screen.getByRole("option", { name: "A,B,C,..." }));
		expect(store.get(numberingStrategyAtom)).toBe("upper-alpha");
	});

	test("種類の選択肢は 5 種類", async () => {
		const user = userEvent.setup();
		setup();
		await user.click(screen.getByLabelText("種類:"));
		expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
			"手入力",
			"1,2,3,...",
			"a,b,c,...",
			"A,B,C,...",
			"なし",
		]);
	});

	test("位置を変えるとラベルの位置が変わる", async () => {
		const user = userEvent.setup();
		const { store } = setup();
		await user.click(screen.getByLabelText("位置:"));
		await user.click(screen.getByRole("option", { name: "画像の下" }));
		expect(store.get(labelModeAtom)).toBe("below");
	});
});

describe("SettingsSidebar の「書き出し」ボタン", () => {
	test("画像がなければ押せない", () => {
		setup();
		expect(screen.getByRole("button", { name: "書き出し" })).toBeDisabled();
	});

	test("画像があれば押せる", () => {
		setup([[img("a"), empty("b")]]);
		expect(screen.getByRole("button", { name: "書き出し" })).toBeEnabled();
	});
});
