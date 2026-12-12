import { render, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import CanvasRenderer from "@/components/CanvasRenderer";
import {
	fontSizeAtom,
	gapAtom,
	gridMatrixAtom,
	type LabelMode,
	labelModeAtom,
	numberingStrategyAtom,
} from "@/state/gridAtoms";
import type { CanvasHandle } from "@/types/canvas";
import type { CellItem } from "@/types/cell";
import {
	type DrawCall,
	installMockCanvas,
	installMockImage,
} from "./__mock__/mockCanvas";

const cell = (id: string, w: number, h: number, label?: string): CellItem => ({
	id,
	src: `blob:${id}#${w}x${h}`,
	fileName: `${id}.png`,
	width: w,
	height: h,
	label,
});

let canvas: ReturnType<typeof installMockCanvas>;
let image: ReturnType<typeof installMockImage>;

beforeEach(() => {
	localStorage.clear();
	canvas = installMockCanvas(100);
	image = installMockImage();
});
afterEach(() => {
	canvas.restore();
	image.restore();
});

type Setup = {
	matrix: CellItem[][];
	labelMode?: LabelMode;
	gap?: number;
	fontSize?: number;
};

const renderGrid = async ({
	matrix,
	labelMode = "overlay",
	gap = 10,
	fontSize = 20,
}: Setup) => {
	const store = createStore();
	store.set(gridMatrixAtom, matrix);
	store.set(labelModeAtom, labelMode);
	store.set(gapAtom, gap);
	store.set(fontSizeAtom, fontSize);
	store.set(numberingStrategyAtom, "user");
	const ref = createRef<CanvasHandle>();
	const utils = render(
		<Provider store={store}>
			<CanvasRenderer ref={ref} />
		</Provider>,
	);
	const expectedImages = matrix.flat().filter((c) => c.src).length;
	await waitFor(() =>
		expect(canvas.calls.filter((c) => c.op === "drawImage")).toHaveLength(
			expectedImages,
		),
	);
	// 描画対象の canvas (ref が指す、最後に置かれた canvas)
	const target = Array.from(utils.container.querySelectorAll("canvas")).at(
		-1,
	) as HTMLCanvasElement;
	return { store, ref, target, ...utils };
};

const images = (calls: DrawCall[]) =>
	calls
		.filter((c) => c.op === "drawImage")
		.map((c) => (c.args as unknown[]).slice(1));
const texts = (calls: DrawCall[]) =>
	calls.filter((c) => c.op === "fillText").map((c) => c.args);

describe("CanvasRenderer の描画 (overlay)", () => {
	test("列幅と行高は最大の画像に合わせ、gap を挟んで並べる", async () => {
		const { target } = await renderGrid({
			matrix: [
				[cell("a", 100, 50), cell("b", 200, 80)],
				[cell("c", 300, 40), cell("d", 50, 60)],
			],
			gap: 10,
		});
		// 列幅 [300, 200]、行高 [80, 60]
		expect(target.width).toBe(300 + 200 + 10);
		expect(target.height).toBe(80 + 60 + 10);
		expect(images(canvas.calls)).toEqual([
			[0, 0, 100, 50],
			[310, 0, 200, 80],
			[0, 90, 300, 40],
			[310, 90, 50, 60],
		]);
	});

	test("空のセルは描画しないが、場所は空ける", async () => {
		const { target } = await renderGrid({
			matrix: [[{ id: "x" }, cell("b", 200, 80)]],
			gap: 10,
		});
		expect(target.width).toBe(0 + 200 + 10);
		expect(images(canvas.calls)).toEqual([[10, 0, 200, 80]]);
	});

	test("ラベルは画像の左上に白い背景つきで重ねる", async () => {
		await renderGrid({
			matrix: [[cell("a", 400, 300, "Label A")]],
			fontSize: 20,
		});
		const rect = canvas.calls.find((c) => c.op === "fillRect");
		const text = canvas.calls.find((c) => c.op === "fillText");
		// 文字幅 100 + 余白 6 * 2、高さは fontSize + 余白 6 * 2
		expect(rect?.args).toEqual([4, 4, 112, 32]);
		expect(rect?.state.fillStyle).toBe("#fff");
		expect(text?.args).toEqual(["Label A", 10, 10]);
		expect(text?.state.fillStyle).toBe("#000");
		expect(text?.state.font).toBe("20px sans-serif");
		// 画像の上に重ねるので、画像が先に描かれる
		const order = canvas.calls.map((c) => c.op);
		expect(order.indexOf("drawImage")).toBeLessThan(order.indexOf("fillRect"));
		expect(order.indexOf("fillRect")).toBeLessThan(order.indexOf("fillText"));
	});

	test("ラベルのない画像には何も重ねない", async () => {
		await renderGrid({ matrix: [[cell("a", 400, 300)]] });
		expect(canvas.calls.map((c) => c.op)).toEqual(["drawImage"]);
	});

	test("overlay ではラベルがあってもキャンバスの高さは変わらない", async () => {
		const { target } = await renderGrid({
			matrix: [[cell("a", 400, 300, "x")]],
		});
		expect(target.height).toBe(300);
	});
});

describe("CanvasRenderer の描画 (above)", () => {
	test("ラベルを上に書き、画像をその分だけ下げる", async () => {
		const { target } = await renderGrid({
			matrix: [[cell("a", 400, 300, "Top")]],
			labelMode: "above",
			fontSize: 20,
		});
		// ラベルの高さは fontSize + 6
		expect(target.height).toBe(300 + 26);
		expect(texts(canvas.calls)).toEqual([["Top", 2, 2]]);
		expect(images(canvas.calls)).toEqual([[0, 26, 400, 300]]);
	});

	test("2 行目はラベル込みの行高と gap の分だけ下にずれる", async () => {
		await renderGrid({
			matrix: [[cell("a", 100, 100, "A")], [cell("b", 100, 100, "B")]],
			labelMode: "above",
			fontSize: 20,
			gap: 10,
		});
		expect(texts(canvas.calls)).toEqual([
			["A", 2, 2],
			["B", 2, 138],
		]);
		expect(images(canvas.calls)).toEqual([
			[0, 26, 100, 100],
			[0, 162, 100, 100],
		]);
	});

	test("ラベルのない画像は行の上端に描く", async () => {
		await renderGrid({
			matrix: [[cell("a", 100, 100)]],
			labelMode: "above",
		});
		expect(images(canvas.calls)).toEqual([[0, 0, 100, 100]]);
		expect(texts(canvas.calls)).toEqual([]);
	});
});

describe("CanvasRenderer の描画 (below)", () => {
	test("画像を上に描き、ラベルをその下に書く", async () => {
		const { target } = await renderGrid({
			matrix: [[cell("a", 400, 300, "Bottom")]],
			labelMode: "below",
			fontSize: 20,
		});
		expect(target.height).toBe(300 + 26);
		expect(images(canvas.calls)).toEqual([[0, 0, 400, 300]]);
		expect(texts(canvas.calls)).toEqual([["Bottom", 2, 304]]);
	});

	test("背の低い画像のラベルは、行でいちばん高い画像の下端に揃う", async () => {
		await renderGrid({
			matrix: [[cell("a", 100, 300, "tall"), cell("b", 100, 100, "short")]],
			labelMode: "below",
			fontSize: 20,
			gap: 0,
		});
		expect(texts(canvas.calls)).toEqual([
			["tall", 2, 304],
			["short", 102, 304],
		]);
	});
});

describe("CanvasRenderer の自動採番", () => {
	test("numeric では (1), (2) を描く", async () => {
		const store = createStore();
		store.set(gridMatrixAtom, [
			[cell("a", 100, 100, "ignored"), cell("b", 100, 100, "ignored")],
		]);
		store.set(numberingStrategyAtom, "numeric");
		store.set(labelModeAtom, "overlay");
		render(
			<Provider store={store}>
				<CanvasRenderer />
			</Provider>,
		);
		await waitFor(() =>
			expect(texts(canvas.calls).map((a) => a[0])).toEqual(["(1)", "(2)"]),
		);
	});

	test("none ではラベルを描かない", async () => {
		const store = createStore();
		store.set(gridMatrixAtom, [[cell("a", 100, 100, "ignored")]]);
		store.set(numberingStrategyAtom, "none");
		render(
			<Provider store={store}>
				<CanvasRenderer />
			</Provider>,
		);
		await waitFor(() => expect(images(canvas.calls)).toHaveLength(1));
		expect(texts(canvas.calls)).toEqual([]);
	});
});

describe("CanvasRenderer の再描画と書き出し", () => {
	test("設定が変わると描き直す", async () => {
		const { store, target } = await renderGrid({
			matrix: [[cell("a", 100, 100), cell("b", 100, 100)]],
			gap: 10,
		});
		expect(target.width).toBe(210);
		store.set(gapAtom, 50);
		await waitFor(() => expect(target.width).toBe(250));
	});

	test("exportPNG は描き直してから PNG の Blob を返す", async () => {
		const { ref } = await renderGrid({
			matrix: [[cell("a", 100, 100)]],
		});
		const before = images(canvas.calls).length;
		const blob = await ref.current?.exportPNG();
		expect(blob).toBeInstanceOf(Blob);
		expect(blob?.type).toBe("image/png");
		expect((canvas.toBlob.mock.calls[0] as unknown[])[1]).toBe("image/png");
		expect(images(canvas.calls).length).toBeGreaterThan(before);
	});

	test("toBlob が null を返しても空の Blob を返す", async () => {
		const { ref } = await renderGrid({
			matrix: [[cell("a", 100, 100)]],
		});
		canvas.toBlob.mockImplementationOnce((cb: BlobCallback) => cb(null));
		const blob = await ref.current?.exportPNG();
		expect(blob).toBeInstanceOf(Blob);
		expect(blob?.size).toBe(0);
	});
});

describe("CanvasRenderer の表示切り替え", () => {
	test("preview のときだけプレビュー用の領域を表示する", () => {
		const { container, rerender } = render(<CanvasRenderer preview />);
		const [hidden, visible] = Array.from(
			container.querySelectorAll<HTMLElement>(".relative > div"),
		);
		expect(hidden.style.display).toBe("none");
		expect(visible.style.display).toBe("block");
		expect(visible.style.maxWidth).toBe("960px");

		rerender(<CanvasRenderer preview previewMaxWidth="90vw" />);
		expect(visible.style.maxWidth).toBe("90vw");

		rerender(<CanvasRenderer />);
		expect(hidden.style.display).toBe("block");
		expect(visible.style.display).toBe("none");
	});
});
