import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import Header from "@/components/Header";

describe("Header", () => {
	test("アプリ名と Help ボタンを表示する", () => {
		render(<Header />);
		expect(
			screen.getByRole("heading", { name: "Image Lattice" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Help" })).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	test("Help を押すと使い方のダイアログが開く", async () => {
		render(<Header />);
		fireEvent.click(screen.getByRole("button", { name: "Help" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("使い方 — Image Lattice");
		expect(dialog).toHaveTextContent("基本操作");
		expect(dialog).toHaveTextContent("エクスポート");
		expect(dialog).toHaveTextContent("注意点");
	});
});
