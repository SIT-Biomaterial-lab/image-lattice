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
		expect(screen.getByLabelText("Rows:")).toHaveValue(2);
		expect(screen.getByLabelText("Cols:")).toHaveValue(3);
		expect(screen.getByLabelText("Gap:")).toHaveValue(10);
		expect(screen.getByLabelText("Font size:")).toHaveValue(72);
	});

	test("Rows と Cols を変えるとグリッドの大きさが変わる", () => {
		const { store, commit } = setup();
		commit("Rows:", "3");
		commit("Cols:", "4");
		expect(store.get(rowsAtom)).toBe(3);
		expect(store.get(colsAtom)).toBe(4);
		expect(store.get(cellsAtom)).toHaveLength(12);
	});

	test("Rows は 1 から 10 の範囲に丸められる", () => {
		const { store, commit } = setup();
		commit("Rows:", "11");
		expect(store.get(rowsAtom)).toBe(10);
		commit("Rows:", "0");
		expect(store.get(rowsAtom)).toBe(1);
	});

	test("Gap と Font size を変えると設定に反映される", () => {
		const { store, commit } = setup();
		commit("Gap:", "25");
		commit("Font size:", "36");
		expect(store.get(gapAtom)).toBe(25);
		expect(store.get(fontSizeAtom)).toBe(36);
	});

	test("Gap と Font size は 0 を許す", () => {
		const { store, commit } = setup();
		commit("Gap:", "0");
		commit("Font size:", "0");
		expect(store.get(gapAtom)).toBe(0);
		expect(store.get(fontSizeAtom)).toBe(0);
	});

	test("設定は localStorage に保存される", () => {
		const { commit } = setup();
		commit("Gap:", "25");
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
		commit("Rows:", "1");
		expect(screen.queryByText("グリッドの変更を確認")).toBeNull();
		expect(store.get(rowsAtom)).toBe(1);
	});

	test("画像が消える変更では、消える枚数を示して確認する", () => {
		const { store, commit } = twoByTwo();
		commit("Rows:", "1");
		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText("グリッドの変更を確認")).toBeVisible();
		expect(within(dialog).getByText("2")).toBeInTheDocument();
		expect(dialog).toHaveTextContent("列を拡張し、画像を保持します");
		// 答えるまではグリッドを変えない
		expect(store.get(rowsAtom)).toBe(2);
	});

	test("「削除」で入りきらない画像を捨てて適用する", () => {
		const { store, commit, ids } = twoByTwo();
		commit("Rows:", "1");
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(2);
		expect(ids()).toEqual(["a", "b"]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("「画像を保持」で列を広げて全画像を残す", () => {
		const { store, commit, ids } = twoByTwo();
		commit("Rows:", "1");
		fireEvent.click(screen.getByRole("button", { name: "画像を保持" }));
		expect(store.get(rowsAtom)).toBe(1);
		expect(store.get(colsAtom)).toBe(4);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("「キャンセル」で何も変えず、入力欄を元の値に戻す", () => {
		const { store, commit, ids } = twoByTwo();
		commit("Rows:", "1");
		fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
		expect(store.get(rowsAtom)).toBe(2);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.getByLabelText("Rows:")).toHaveValue(2);
	});

	test("Esc で閉じてもキャンセルと同じ扱いになる", async () => {
		const user = userEvent.setup();
		const { store, commit } = twoByTwo();
		commit("Rows:", "1");
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(store.get(rowsAtom)).toBe(2);
		expect(screen.getByLabelText("Rows:")).toHaveValue(2);
	});

	test("列を減らすときは行を拡張する案内になり、保持すると行が増える", () => {
		const { store, commit, ids } = twoByTwo();
		commit("Cols:", "1");
		const dialog = screen.getByRole("dialog");
		expect(dialog).toHaveTextContent("行を拡張し、画像を保持します");
		fireEvent.click(screen.getByRole("button", { name: "画像を保持" }));
		expect(store.get(colsAtom)).toBe(1);
		expect(store.get(rowsAtom)).toBe(4);
		expect(ids()).toEqual(["a", "b", "c", "d"]);
	});

	test("列の変更をキャンセルすると Cols の入力欄が元に戻る", () => {
		const { store, commit } = twoByTwo();
		commit("Cols:", "1");
		fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
		expect(store.get(colsAtom)).toBe(2);
		expect(screen.getByLabelText("Cols:")).toHaveValue(2);
	});
});

describe("SettingsSidebar の選択項目", () => {
	test("Type を変えると採番方法が変わる", async () => {
		const user = userEvent.setup();
		const { store } = setup();
		await user.click(screen.getByLabelText("Type:"));
		await user.click(screen.getByRole("option", { name: "A,B,C,..." }));
		expect(store.get(numberingStrategyAtom)).toBe("upper-alpha");
	});

	test("Type の選択肢は 5 種類", async () => {
		const user = userEvent.setup();
		setup();
		await user.click(screen.getByLabelText("Type:"));
		expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
			"User defined",
			"1,2,3,...",
			"a,b,c,...",
			"A,B,C,...",
			"None",
		]);
	});

	test("Position を変えるとラベルの位置が変わる", async () => {
		const user = userEvent.setup();
		const { store } = setup();
		await user.click(screen.getByLabelText("Position:"));
		await user.click(screen.getByRole("option", { name: "Below image" }));
		expect(store.get(labelModeAtom)).toBe("below");
	});
});

describe("SettingsSidebar の Export ボタン", () => {
	test("画像がなければ押せない", () => {
		setup();
		expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
	});

	test("画像があれば押せる", () => {
		setup([[img("a"), empty("b")]]);
		expect(screen.getByRole("button", { name: "Export" })).toBeEnabled();
	});
});
