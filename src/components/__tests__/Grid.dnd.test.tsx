import type { DragEndEvent } from "@dnd-kit/core";
import { act, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Grid, { buildAnnouncements } from "@/components/Grid";
import {
	cellsAtom,
	colsAtom,
	gridMatrixAtom,
	rowsAtom,
} from "@/state/gridAtoms";
import type { CellItem } from "@/types/cell";

// jsdom ではポインタによるドラッグを再現できないので、
// DndContext に渡された onDragEnd を捕まえて直接呼ぶ。
const captured = vi.hoisted(() => ({
	onDragEnd: undefined as ((e: DragEndEvent) => void) | undefined,
}));
vi.mock("@dnd-kit/core", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@dnd-kit/core")>();
	return {
		...actual,
		DndContext: (props: React.ComponentProps<typeof actual.DndContext>) => {
			captured.onDragEnd = props.onDragEnd;
			return <actual.DndContext {...props} />;
		},
	};
});

const img = (id: string): CellItem => ({
	id,
	src: `data:image/png;base64,${id}`,
	fileName: `${id}.png`,
	label: id,
});
const empty = (id: string): CellItem => ({ id });

const setup = (matrix: CellItem[][]) => {
	const store = createStore();
	store.set(gridMatrixAtom, matrix);
	const utils = render(
		<Provider store={store}>
			<Grid />
		</Provider>,
	);
	const drag = (activeId: string, overId: string | null) =>
		act(() => {
			captured.onDragEnd?.({
				active: { id: activeId },
				over: overId === null ? null : { id: overId },
			} as unknown as DragEndEvent);
		});
	const order = () => store.get(cellsAtom).map((c) => c.id);
	return { store, drag, order, ...utils };
};

beforeEach(() => {
	localStorage.clear();
	captured.onDragEnd = undefined;
});

describe("Grid の並べ替え", () => {
	test("前のセルを後ろへ動かすと、間のセルが前に詰まる", () => {
		const { drag, order } = setup([[img("a"), img("b"), img("c")]]);
		drag("a", "c");
		expect(order()).toEqual(["b", "c", "a"]);
	});

	test("後ろのセルを前へ動かすと、間のセルが後ろにずれる", () => {
		const { drag, order } = setup([[img("a"), img("b"), img("c")]]);
		drag("c", "a");
		expect(order()).toEqual(["c", "a", "b"]);
	});

	test("行をまたいで並べ替えられ、行数と列数は変わらない", () => {
		const { store, drag, order } = setup([
			[img("a"), img("b")],
			[img("c"), img("d")],
		]);
		drag("a", "d");
		expect(order()).toEqual(["b", "c", "d", "a"]);
		expect(store.get(rowsAtom)).toBe(2);
		expect(store.get(colsAtom)).toBe(2);
	});

	test("空のセルも並べ替えの対象になり、画像の内容は保たれる", () => {
		const { store, drag } = setup([[img("a"), empty("x"), img("b")]]);
		drag("a", "x");
		const cells = store.get(cellsAtom);
		expect(cells.map((c) => c.id)).toEqual(["x", "a", "b"]);
		expect(cells[0].src).toBeUndefined();
		expect(cells[1]).toEqual(img("a"));
	});

	test("同じ場所に落としたときは何も変えない", () => {
		const { store, drag } = setup([[img("a"), img("b")]]);
		const before = store.get(gridMatrixAtom);
		drag("a", "a");
		expect(store.get(gridMatrixAtom)).toBe(before);
	});

	test("グリッドの外に落としたときは何も変えない", () => {
		const { store, drag } = setup([[img("a"), img("b")]]);
		const before = store.get(gridMatrixAtom);
		drag("a", null);
		expect(store.get(gridMatrixAtom)).toBe(before);
	});

	test("知らない id が来たときは何も変えない", () => {
		const { store, drag } = setup([[img("a"), img("b")]]);
		const before = store.get(gridMatrixAtom);
		drag("a", "ghost");
		drag("ghost", "a");
		expect(store.get(gridMatrixAtom)).toBe(before);
	});

	test("並べ替えた順に画面にも表示される", () => {
		const { drag, container } = setup([[img("a"), img("b"), img("c")]]);
		drag("a", "c");
		const shown = Array.from(
			container.querySelectorAll<HTMLImageElement>("img"),
		).map((el) => el.alt);
		expect(shown).toEqual(["b.png", "c.png", "a.png"]);
	});
});

describe("Grid の表示", () => {
	test("列数に合わせて grid-template-columns を設定する", () => {
		const { container } = setup([
			[empty("a"), empty("b"), empty("c"), empty("d")],
		]);
		expect(container.querySelector(".grid")).toHaveStyle(
			"grid-template-columns: repeat(4, 1fr)",
		);
	});
});

describe("Grid の読み上げ案内", () => {
	const positions: Record<string, number> = { a: 1, b: 2 };
	const announcements = buildAnnouncements((id) => positions[String(id)]);
	const arg = (active: string, over: string | null) =>
		({
			active: { id: active },
			over: over === null ? null : { id: over },
		}) as unknown as Parameters<typeof announcements.onDragEnd>[0];

	test("つかむ、動かす、置く、取り消すを日本語で知らせる", () => {
		expect(announcements.onDragStart(arg("a", null))).toBe(
			"セル 1 をつかみました。",
		);
		expect(announcements.onDragOver(arg("a", "b"))).toBe(
			"セル 1 を セル 2 の位置に動かしました。",
		);
		expect(announcements.onDragOver(arg("a", null))).toBe(
			"セル 1 はどのセルの上にもありません。",
		);
		expect(announcements.onDragEnd(arg("a", "b"))).toBe(
			"セル 1 を セル 2 の位置に置きました。",
		);
		expect(announcements.onDragEnd(arg("a", null))).toBe(
			"セル 1 を元の位置に戻しました。",
		);
		expect(announcements.onDragCancel(arg("a", null))).toBe(
			"並べ替えを取り消しました。セル 1 を元の位置に戻しました。",
		);
	});

	test("画面には英語の案内を出さない", () => {
		const { container } = setup([[img("a"), img("b")]]);
		expect(container.ownerDocument.body.textContent).not.toMatch(
			/draggable item|space bar/i,
		);
		expect(container.ownerDocument.body.textContent).toContain(
			"スペースキーでつかみます",
		);
	});
});
