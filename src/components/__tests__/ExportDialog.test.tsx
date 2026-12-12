import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ExportDialog from "@/components/ExportDialog";
import { gridMatrixAtom } from "@/state/gridAtoms";
import type { CellItem } from "@/types/cell";
import { installMockCanvas, installMockImage } from "./__mock__/mockCanvas";

const img = (id: string): CellItem => ({
	id,
	src: `blob:${id}#100x100`,
	fileName: `${id}.png`,
	label: id,
});

let canvas: ReturnType<typeof installMockCanvas>;
let image: ReturnType<typeof installMockImage>;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;

beforeEach(() => {
	localStorage.clear();
	canvas = installMockCanvas();
	image = installMockImage();
	URL.createObjectURL = vi.fn(() => "blob:exported");
	URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
	canvas.restore();
	image.restore();
	URL.createObjectURL = originalCreate;
	URL.revokeObjectURL = originalRevoke;
	vi.restoreAllMocks();
});

const setup = (matrix: CellItem[][]) => {
	const store = createStore();
	store.set(gridMatrixAtom, matrix);
	render(
		<Provider store={store}>
			<ExportDialog />
		</Provider>,
	);
};

describe("ExportDialog", () => {
	test("画像がなければ Export ボタンは押せない", () => {
		setup([[{ id: "a" }, { id: "b" }]]);
		expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
	});

	test("Export を押すとプレビューつきのダイアログが開く", async () => {
		setup([[img("a"), { id: "b" }]]);
		expect(screen.queryByRole("dialog")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Export" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("Export preview");
		expect(
			screen.getByRole("button", { name: "Download PNG" }),
		).toBeInTheDocument();
		// プレビュー用と書き出し用の両方が描画される
		await waitFor(() =>
			expect(
				canvas.calls.filter((c) => c.op === "drawImage").length,
			).toBeGreaterThanOrEqual(2),
		);
	});

	test("Download PNG で lattice.png をダウンロードし、URL を解放する", async () => {
		setup([[img("a"), { id: "b" }]]);
		fireEvent.click(screen.getByRole("button", { name: "Export" }));
		await screen.findByRole("dialog");

		const clicked: { href: string; download: string }[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
			this: HTMLAnchorElement,
		) {
			clicked.push({ href: this.href, download: this.download });
		});

		fireEvent.click(screen.getByRole("button", { name: "Download PNG" }));

		await waitFor(() => expect(clicked).toHaveLength(1));
		expect(clicked[0]).toEqual({
			href: "blob:exported",
			download: "lattice.png",
		});
		const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
		expect(blob.type).toBe("image/png");
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:exported");
		// 一時的に作ったリンクは残さない
		expect(document.querySelector("a[download]")).toBeNull();
	});

	test("Close でダイアログが閉じる", async () => {
		setup([[img("a")]]);
		fireEvent.click(screen.getByRole("button", { name: "Export" }));
		await screen.findByRole("dialog");
		fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});
});
