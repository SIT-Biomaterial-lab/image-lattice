import { render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import Grid from "@/components/Grid";
import { gridMatrixAtom, replaceCellsAtom } from "@/state/gridAtoms";

// gridMatrixAtom をテスト用にオーバーライド
describe("Grid", () => {
	test("正しい行と列でグリッドをレンダリングする", () => {
		const store = createStore();
		store.set(
			gridMatrixAtom,
			Array.from({ length: 3 }).map(() =>
				Array.from({ length: 3 }).map(() => ({ id: crypto.randomUUID() })),
			),
		);

		const { container } = render(
			<Provider store={store}>
				<Grid />
			</Provider>,
		);

		expect(container.querySelectorAll(".grid > .border").length).toBe(9);
		expect(container.querySelector(".grid")).toHaveStyle(
			"grid-template-columns: repeat(3, 1fr)",
		);
	});

	test("大きなグリッドをクラッシュせずにレンダリングする", () => {
		const store = createStore();
		store.set(
			gridMatrixAtom,
			Array.from({ length: 10 }).map(() =>
				Array.from({ length: 10 }).map(() => ({ id: crypto.randomUUID() })),
			),
		);

		const { container } = render(
			<Provider store={store}>
				<Grid />
			</Provider>,
		);

		expect(container.querySelectorAll(".grid > .border").length).toBe(100);
	});

	test("SortableItem が正しくレンダリングされる", () => {
		const store = createStore();
		const fixedId = "test-id-1"; // 固定された ID を使用
		store.set(replaceCellsAtom, [{ id: fixedId }]);

		const { container } = render(
			<Provider store={store}>
				<Grid />
			</Provider>,
		);

		const sortableItem = container.querySelector(`[data-id='${fixedId}']`); // 固定 ID を参照
		expect(sortableItem).not.toBeNull();
		expect(sortableItem).toBeInTheDocument();
	});
});
