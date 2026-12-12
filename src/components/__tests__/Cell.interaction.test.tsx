import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Cell from "@/components/Cell";
import { loadImageFile, revokeObjectUrlIfNeeded } from "@/lib/file";
import {
	cellsAtom,
	gridMatrixAtom,
	numberingStrategyAtom,
	rowsAtom,
} from "@/state/gridAtoms";
import type { CellItem } from "@/types/cell";

vi.mock("@/lib/file", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/file")>();
	return {
		...actual,
		loadImageFile: vi.fn(),
		revokeObjectUrlIfNeeded: vi.fn(),
	};
});

const img = (id: string): CellItem => ({
	id,
	src: `blob:${id}`,
	fileName: `${id}.png`,
	label: id,
});
const empty = (id: string): CellItem => ({ id });
const file = (name: string) => new File(["x"], name, { type: "image/png" });

const setup = (matrix: CellItem[][], index = 0) => {
	const store = createStore();
	store.set(gridMatrixAtom, matrix);
	const id = matrix.flat()[index].id;
	const utils = render(
		<Provider store={store}>
			<Cell i={index} id={id} />
		</Provider>,
	);
	const root = utils.container.querySelector(
		`[data-id='${id}']`,
	) as HTMLElement;
	const names = () => store.get(cellsAtom).map((c) => c.fileName);
	return { store, root, names, ...utils };
};

beforeEach(() => {
	localStorage.clear();
	vi.clearAllMocks();
	vi.mocked(loadImageFile).mockImplementation(async (f: File) => ({
		src: `blob:${f.name}`,
		width: 10,
		height: 10,
		isObjectUrl: true,
	}));
});

describe("Cell (空のセル)", () => {
	test("ファイル選択は画像と TIFF を受け付け、複数選択できる", () => {
		const { container } = setup([[empty("a")]]);
		const input = container.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		expect(input.accept).toBe("image/*,.tif,.tiff");
		expect(input.multiple).toBe(true);
	});

	test("Select File を押すとファイル選択が開く", () => {
		const { container } = setup([[empty("a")]]);
		const input = container.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		const click = vi.spyOn(input, "click").mockImplementation(() => {});
		fireEvent.pointerDown(screen.getByRole("button", { name: "Select File" }));
		expect(click).toHaveBeenCalledTimes(1);
	});

	test("1 ファイルを選ぶとそのセルに入り、表示が画像に切り替わる", async () => {
		const { container, names } = setup([[empty("a"), empty("b")]], 1);
		const input = container.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		fireEvent.change(input, { target: { files: [file("one.png")] } });
		await waitFor(() =>
			expect(screen.getByAltText("one.png")).toBeInTheDocument(),
		);
		expect(names()).toEqual([undefined, "one.png"]);
		expect(screen.getByDisplayValue("one")).toBeInTheDocument();
	});

	test("複数ファイルを選ぶと空のセルに順に入り、足りなければ行が増える", async () => {
		const { store, container, names } = setup([[empty("a"), empty("b")]]);
		const input = container.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		fireEvent.change(input, {
			target: { files: [file("1.png"), file("2.png"), file("3.png")] },
		});
		await waitFor(() => expect(store.get(rowsAtom)).toBe(2));
		await waitFor(() =>
			expect(names()).toEqual(["1.png", "2.png", "3.png", undefined]),
		);
	});

	test("ファイルを選ばずに閉じたときは何もしない", () => {
		const { container } = setup([[empty("a")]]);
		const input = container.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		fireEvent.change(input, { target: { files: [] } });
		expect(loadImageFile).not.toHaveBeenCalled();
	});

	test("1 ファイルをドロップするとそのセルに入る", async () => {
		const { root, names } = setup([[empty("a"), empty("b")]], 1);
		fireEvent.drop(root, { dataTransfer: { files: [file("drop.png")] } });
		await waitFor(() => expect(names()).toEqual([undefined, "drop.png"]));
	});

	test("複数ファイルをドロップすると、落とした場所に関係なく空のセルを前から埋める", async () => {
		const { root, names } = setup([[empty("a"), empty("b"), empty("c")]], 2);
		fireEvent.drop(root, {
			dataTransfer: { files: [file("1.png"), file("2.png")] },
		});
		await waitFor(() => expect(names()).toEqual(["1.png", "2.png", undefined]));
	});

	test("ファイルを含まないドロップは無視する", () => {
		const { root } = setup([[empty("a")]]);
		fireEvent.drop(root, { dataTransfer: { files: [] } });
		expect(loadImageFile).not.toHaveBeenCalled();
	});

	test("ドロップは親に伝播させない (全体のドロップ処理と二重にならない)", () => {
		const parentDrop = vi.fn();
		const store = createStore();
		store.set(gridMatrixAtom, [[empty("a")]]);
		const { container } = render(
			<div onDrop={parentDrop}>
				<Provider store={store}>
					<Cell i={0} id="a" />
				</Provider>
			</div>,
		);
		fireEvent.drop(container.querySelector("[data-id='a']") as HTMLElement, {
			dataTransfer: { files: [file("x.png")] },
		});
		expect(parentDrop).not.toHaveBeenCalled();
	});

	test("dragover の既定動作を止める (ドロップを受け付けるため)", () => {
		const { root } = setup([[empty("a")]]);
		// fireEvent は preventDefault されると false を返す
		expect(fireEvent.dragOver(root)).toBe(false);
	});
});

describe("Cell (画像のあるセル)", () => {
	test("ラベルを編集するとセルに反映される", () => {
		const { store } = setup([[img("a"), empty("b")]]);
		fireEvent.change(screen.getByDisplayValue("a"), {
			target: { value: "new label" },
		});
		expect(store.get(cellsAtom)[0].label).toBe("new label");
		expect(screen.getByDisplayValue("new label")).toBeInTheDocument();
	});

	test("ラベルを空にできる", () => {
		const { store } = setup([[img("a")]]);
		fireEvent.change(screen.getByDisplayValue("a"), { target: { value: "" } });
		expect(store.get(cellsAtom)[0].label).toBe("");
	});

	test.each([
		"numeric",
		"alpha",
		"upper-alpha",
		"none",
	] as const)("採番が %s のときはラベルを編集できない", (strategy) => {
		const store = createStore();
		store.set(gridMatrixAtom, [[img("a")]]);
		store.set(numberingStrategyAtom, strategy);
		render(
			<Provider store={store}>
				<Cell i={0} id="a" />
			</Provider>,
		);
		expect(screen.getByDisplayValue("a")).toBeDisabled();
	});

	test("採番が user のときはラベルを編集できる", () => {
		setup([[img("a")]]);
		expect(screen.getByDisplayValue("a")).toBeEnabled();
	});

	test("Delete で画像を消し、URL を解放する", async () => {
		const { store } = setup([[img("a"), img("b")]]);
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(revokeObjectUrlIfNeeded).toHaveBeenCalledWith("blob:a");
		const cells = store.get(cellsAtom);
		expect(cells[0].src).toBeUndefined();
		expect(cells[1]).toEqual(img("b"));
	});

	test("画像は並べ替えの邪魔にならないよう draggable を切っている", () => {
		setup([[img("a")]]);
		expect(screen.getByAltText("a.png")).toHaveAttribute("draggable", "false");
	});

	test("ラベル入力と Delete の pointerdown は親に伝播させない (並べ替えが始まらない)", () => {
		const parentPointerDown = vi.fn();
		const store = createStore();
		store.set(gridMatrixAtom, [[img("a")]]);
		render(
			<div onPointerDown={parentPointerDown}>
				<Provider store={store}>
					<Cell i={0} id="a" />
				</Provider>
			</div>,
		);
		fireEvent.pointerDown(screen.getByDisplayValue("a"));
		fireEvent.pointerDown(screen.getByRole("button", { name: "Delete" }));
		expect(parentPointerDown).not.toHaveBeenCalled();
		// 画像そのものはつかんで並べ替えられる
		fireEvent.pointerDown(screen.getByAltText("a.png"));
		expect(parentPointerDown).toHaveBeenCalledTimes(1);
	});

	test("画像のあるセルに 1 ファイルをドロップすると置き換わる", async () => {
		const { root, names } = setup([[img("a")]]);
		fireEvent.drop(root, { dataTransfer: { files: [file("new.png")] } });
		await waitFor(() => expect(names()).toEqual(["new.png"]));
	});
});

describe("Cell (存在しない id)", () => {
	test("空のセルとして表示する", () => {
		const store = createStore();
		render(
			<Provider store={store}>
				<Cell i={0} id="missing" />
			</Provider>,
		);
		expect(screen.getByText("Select File")).toBeInTheDocument();
	});
});
