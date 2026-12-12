import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App from "@/App";
import { loadImageFile } from "@/lib/file";
import { cellsAtom, rowsAtom } from "@/state/gridAtoms";

vi.mock("@/lib/file", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/file")>();
	return { ...actual, loadImageFile: vi.fn() };
});

const file = (name: string) => new File(["x"], name, { type: "image/png" });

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

const setup = () => {
	const store = createStore();
	const utils = render(
		<Provider store={store}>
			<App />
		</Provider>,
	);
	return { store, ...utils };
};

describe("App", () => {
	test("ヘッダー、1 行 2 列の空のグリッド、設定パネルを表示する", () => {
		setup();
		expect(
			screen.getByRole("heading", { name: "Image Lattice" }),
		).toBeInTheDocument();
		expect(screen.getAllByText("ファイルを選択")).toHaveLength(2);
		expect(screen.getByText("設定")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "書き出し" })).toBeDisabled();
	});

	test("グリッドの外にファイルをドロップすると、空のセルに入り行が増える", async () => {
		const { store } = setup();
		const dropZone = screen
			.getByText("設定")
			.closest(".flex.grow") as HTMLElement;
		fireEvent.drop(dropZone, {
			dataTransfer: { files: [file("1.png"), file("2.png"), file("3.png")] },
		});
		await waitFor(() =>
			expect(store.get(cellsAtom).map((c) => c.fileName)).toEqual([
				"1.png",
				"2.png",
				"3.png",
				undefined,
			]),
		);
		expect(store.get(rowsAtom)).toBe(2);
		expect(screen.getByAltText("1.png")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "書き出し" })).toBeEnabled();
	});

	test("ドロップ領域は dragover の既定動作を止める", () => {
		setup();
		const dropZone = screen
			.getByText("設定")
			.closest(".flex.grow") as HTMLElement;
		expect(fireEvent.dragOver(dropZone)).toBe(false);
	});

	test("画像を入れて削除すると、「書き出し」がまた押せなくなる", async () => {
		const { store } = setup();
		const input = document.querySelector(
			"input[type=file]",
		) as HTMLInputElement;
		fireEvent.change(input, { target: { files: [file("a.png")] } });
		await waitFor(() =>
			expect(screen.getByAltText("a.png")).toBeInTheDocument(),
		);
		expect(screen.getByRole("button", { name: "書き出し" })).toBeEnabled();
		fireEvent.click(screen.getByRole("button", { name: "削除" }));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "書き出し" })).toBeDisabled(),
		);
		expect(store.get(cellsAtom).every((c) => !c.src)).toBe(true);
	});

	test("設定で行数を増やすとグリッドのセルが増える", () => {
		setup();
		const rows = screen.getByLabelText("行数:");
		fireEvent.change(rows, { target: { value: "3" } });
		fireEvent.blur(rows);
		expect(screen.getAllByText("ファイルを選択")).toHaveLength(6);
	});
});
