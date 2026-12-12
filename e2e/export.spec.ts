import { expect, test } from "@playwright/test";
import { BLUE, GREEN, RED, solidPng, solidTiff, YELLOW } from "./fixtures";
import {
	cells,
	choose,
	dragCell,
	exportPng,
	fileNames,
	isDark,
	opaque,
	selectFiles,
	setLabel,
	setNumber,
	TRANSPARENT,
	WHITE,
} from "./helpers";

// 書き出した PNG を実際にデコードし、画素で検証する。
// 文字の形は環境のフォントに左右されるので、画像の位置と色、
// ラベル領域に文字が描かれているかどうかだけを見る。

test.beforeEach(async ({ page }) => {
	await page.goto("/");
});

test.describe("PNG の書き出し (ラベルなし)", () => {
	test.beforeEach(async ({ page }) => {
		await choose(page, "Type:", "None");
	});

	test("lattice.png という名前で、画像を gap を挟んで並べる", async ({
		page,
	}) => {
		await setNumber(page, "Gap:", 20);
		await selectFiles(page, 0, [
			solidPng("a.png", 200, 150, RED),
			solidPng("b.png", 200, 150, GREEN),
		]);
		await expect(cells(page).nth(1).locator("img")).toBeVisible();

		const png = await exportPng(page);
		expect(png.fileName).toBe("lattice.png");
		expect([png.width, png.height]).toEqual([200 + 20 + 200, 150]);
		expect(png.pixel(0, 0)).toEqual(opaque(RED));
		expect(png.pixel(199, 149)).toEqual(opaque(RED));
		// gap は透明
		expect(png.pixel(200, 75)).toEqual(TRANSPARENT);
		expect(png.pixel(219, 75)).toEqual(TRANSPARENT);
		expect(png.pixel(220, 0)).toEqual(opaque(GREEN));
		expect(png.pixel(419, 149)).toEqual(opaque(GREEN));
	});

	test("2 行 2 列で、列幅と行高はいちばん大きい画像に合わせ、左上に寄せる", async ({
		page,
	}) => {
		await setNumber(page, "Gap:", 10);
		await selectFiles(page, 0, [
			solidPng("a.png", 100, 50, RED),
			solidPng("b.png", 200, 80, GREEN),
			solidPng("c.png", 300, 40, BLUE),
			solidPng("d.png", 50, 60, YELLOW),
		]);
		await expect(cells(page)).toHaveCount(4);
		await expect(cells(page).nth(3).locator("img")).toBeVisible();

		const png = await exportPng(page);
		// 列幅 [300, 200]、行高 [80, 60]
		expect([png.width, png.height]).toEqual([300 + 10 + 200, 80 + 10 + 60]);
		// a: (0,0) 100x50
		expect(png.pixel(99, 49)).toEqual(opaque(RED));
		expect(png.pixel(100, 0)).toEqual(TRANSPARENT);
		expect(png.pixel(0, 50)).toEqual(TRANSPARENT);
		// b: (310,0) 200x80
		expect(png.pixel(310, 0)).toEqual(opaque(GREEN));
		expect(png.pixel(509, 79)).toEqual(opaque(GREEN));
		// c: (0,90) 300x40
		expect(png.pixel(0, 90)).toEqual(opaque(BLUE));
		expect(png.pixel(299, 129)).toEqual(opaque(BLUE));
		expect(png.pixel(0, 130)).toEqual(TRANSPARENT);
		// d: (310,90) 50x60
		expect(png.pixel(310, 90)).toEqual(opaque(YELLOW));
		expect(png.pixel(359, 149)).toEqual(opaque(YELLOW));
		expect(png.pixel(360, 90)).toEqual(TRANSPARENT);
	});

	test("空のセルの場所は空けたまま書き出す", async ({ page }) => {
		await setNumber(page, "Gap:", 10);
		await setNumber(page, "Cols:", 3);
		await selectFiles(page, 0, solidPng("a.png", 100, 100, RED));
		await selectFiles(page, 2, solidPng("c.png", 100, 100, BLUE));
		await expect(cells(page).nth(2).locator("img")).toBeVisible();

		const png = await exportPng(page);
		// 空の列は幅 0 だが、gap は 2 つ入る
		expect([png.width, png.height]).toEqual([100 + 10 + 0 + 10 + 100, 100]);
		expect(png.pixel(50, 50)).toEqual(opaque(RED));
		expect(png.pixel(110, 50)).toEqual(TRANSPARENT);
		expect(png.pixel(120, 50)).toEqual(opaque(BLUE));
	});

	test("gap を 0 にすると画像が隙間なく並ぶ", async ({ page }) => {
		await setNumber(page, "Gap:", 0);
		await selectFiles(page, 0, [
			solidPng("a.png", 100, 100, RED),
			solidPng("b.png", 100, 100, GREEN),
		]);
		await expect(cells(page).nth(1).locator("img")).toBeVisible();
		const png = await exportPng(page);
		expect([png.width, png.height]).toEqual([200, 100]);
		expect(png.pixel(99, 50)).toEqual(opaque(RED));
		expect(png.pixel(100, 50)).toEqual(opaque(GREEN));
	});

	test("並べ替えた順で書き出す", async ({ page }) => {
		await setNumber(page, "Gap:", 0);
		await selectFiles(page, 0, [
			solidPng("a.png", 100, 100, RED),
			solidPng("b.png", 100, 100, GREEN),
		]);
		await expect(cells(page).nth(1).locator("img")).toBeVisible();
		await dragCell(page, 0, 1);
		await expect.poll(() => fileNames(page)).toEqual(["b.png", "a.png"]);
		const png = await exportPng(page);
		expect(png.pixel(50, 50)).toEqual(opaque(GREEN));
		expect(png.pixel(150, 50)).toEqual(opaque(RED));
	});

	test("TIFF を読み込み、同じ色で書き出す", async ({ page }) => {
		await setNumber(page, "Gap:", 0);
		await selectFiles(page, 0, solidTiff("scan.tif", 120, 90, BLUE));
		const img = cells(page).nth(0).locator("img");
		await expect(img).toBeVisible();
		await expect(cells(page).nth(0).getByRole("textbox")).toHaveValue("scan");
		await selectFiles(page, 1, solidPng("b.png", 120, 90, RED));
		await expect(cells(page).nth(1).locator("img")).toBeVisible();

		const png = await exportPng(page);
		expect([png.width, png.height]).toEqual([240, 90]);
		expect(png.pixel(0, 0)).toEqual(opaque(BLUE));
		expect(png.pixel(119, 89)).toEqual(opaque(BLUE));
		expect(png.pixel(120, 0)).toEqual(opaque(RED));
	});
});

test.describe("PNG の書き出し (ラベルあり)", () => {
	const FONT = 20;
	const LABEL_BAND = FONT + 6;

	test.beforeEach(async ({ page }) => {
		await setNumber(page, "Font size:", FONT);
		await setNumber(page, "Gap:", 0);
		await selectFiles(page, 0, solidPng("a.png", 300, 200, RED));
		await expect(cells(page).nth(0).locator("img")).toBeVisible();
		await setLabel(page, 0, "AB");
	});

	test("Overlay: 画像の左上に白い背景つきでラベルを重ねる", async ({
		page,
	}) => {
		await choose(page, "Position:", "Overlay");
		const png = await exportPng(page);
		// ラベルを重ねるだけなので大きさは画像のまま
		expect([png.width, png.height]).toEqual([300, 200]);
		// 白い背景は (4,4) から、高さは FONT + 余白 6 * 2
		expect(png.pixel(3, 3)).toEqual(opaque(RED));
		expect(png.pixel(5, 5)).toEqual(WHITE);
		expect(png.pixel(5, 4 + FONT + 11)).toEqual(WHITE);
		expect(png.pixel(5, 4 + FONT + 12)).toEqual(opaque(RED));
		// 背景の中に黒い文字がある
		expect(
			png.count({ x: 4, y: 4, w: 60, h: FONT + 12 }, isDark),
		).toBeGreaterThan(20);
		// ラベルから離れた場所は画像のまま
		expect(png.pixel(250, 150)).toEqual(opaque(RED));
	});

	test("Above: ラベルの分だけ高さが増え、画像は下にずれる", async ({
		page,
	}) => {
		await choose(page, "Position:", "Above image");
		const png = await exportPng(page);
		expect([png.width, png.height]).toEqual([300, 200 + LABEL_BAND]);
		// 上の帯にラベルの文字、その下に画像
		expect(
			png.count({ x: 0, y: 0, w: 80, h: LABEL_BAND }, isDark),
		).toBeGreaterThan(20);
		expect(png.pixel(299, 0)).toEqual(TRANSPARENT);
		expect(png.pixel(0, LABEL_BAND)).toEqual(opaque(RED));
		expect(png.pixel(299, 200 + LABEL_BAND - 1)).toEqual(opaque(RED));
	});

	test("Below: 画像の下にラベルの帯が付く", async ({ page }) => {
		await choose(page, "Position:", "Below image");
		const png = await exportPng(page);
		expect([png.width, png.height]).toEqual([300, 200 + LABEL_BAND]);
		expect(png.pixel(0, 0)).toEqual(opaque(RED));
		expect(png.pixel(299, 199)).toEqual(opaque(RED));
		expect(png.pixel(299, 200)).toEqual(TRANSPARENT);
		expect(
			png.count({ x: 0, y: 200, w: 80, h: LABEL_BAND }, isDark),
		).toBeGreaterThan(20);
	});

	test("ラベルを空にすると何も重ねない", async ({ page }) => {
		await choose(page, "Position:", "Overlay");
		await setLabel(page, 0, "");
		const png = await exportPng(page);
		expect(png.pixel(5, 5)).toEqual(opaque(RED));
		expect(png.count({ x: 0, y: 0, w: 300, h: 200 }, isDark)).toBe(0);
	});

	test("Type を None にするとラベルを描かない", async ({ page }) => {
		await choose(page, "Position:", "Overlay");
		await choose(page, "Type:", "None");
		const png = await exportPng(page);
		expect(png.pixel(5, 5)).toEqual(opaque(RED));
	});

	test("自動採番でもラベルが描かれる", async ({ page }) => {
		await choose(page, "Position:", "Overlay");
		await choose(page, "Type:", "1,2,3,...");
		const png = await exportPng(page);
		expect(png.pixel(5, 5)).toEqual(WHITE);
		expect(
			png.count({ x: 4, y: 4, w: 60, h: FONT + 12 }, isDark),
		).toBeGreaterThan(20);
	});
});

test.describe("書き出しダイアログ", () => {
	test("プレビューを表示し、Close で閉じる", async ({ page }) => {
		await selectFiles(page, 0, solidPng("a.png", 200, 150, RED));
		await expect(cells(page).nth(0).locator("img")).toBeVisible();
		await page.getByRole("button", { name: "Export", exact: true }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog).toContainText("Export preview");
		await expect(dialog.locator("canvas:visible")).toHaveCount(1);
		await dialog.getByRole("button", { name: "Close" }).first().click();
		await expect(dialog).toBeHidden();
	});
});
