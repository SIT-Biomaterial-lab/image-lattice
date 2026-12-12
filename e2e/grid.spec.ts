import { expect, test } from "@playwright/test";
import { BLUE, GREEN, RED, solidPng, YELLOW } from "./fixtures";
import {
	cells,
	choose,
	dragCell,
	dropFiles,
	fileNames,
	selectFiles,
	setNumber,
} from "./helpers";

const a = solidPng("a.png", 200, 150, RED);
const b = solidPng("b.png", 200, 150, GREEN);
const c = solidPng("c.png", 200, 150, BLUE);
const d = solidPng("d.png", 200, 150, YELLOW);

test.beforeEach(async ({ page }) => {
	await page.goto("/");
});

test.describe("初期表示", () => {
	test("1 行 2 列の空のグリッドと既定の設定で始まる", async ({ page }) => {
		await expect(
			page.getByRole("heading", { name: "Image Lattice" }),
		).toBeVisible();
		await expect(cells(page)).toHaveCount(2);
		await expect(page.getByLabel("行数:")).toHaveValue("1");
		await expect(page.getByLabel("列数:")).toHaveValue("2");
		await expect(page.getByLabel("間隔:")).toHaveValue("10");
		await expect(page.getByLabel("文字サイズ:")).toHaveValue("72");
		await expect(
			page.getByRole("button", { name: "書き出し", exact: true }),
		).toBeDisabled();
	});

	test("実行時エラーを出さずに表示できる", async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		page.on("console", (m) => {
			if (m.type() === "error") errors.push(m.text());
		});
		await page.reload();
		await expect(cells(page)).toHaveCount(2);
		expect(errors).toEqual([]);
	});

	test("ヘルプを押すと使い方が開く", async ({ page }) => {
		await page.getByRole("button", { name: "ヘルプ" }).click();
		await expect(page.getByRole("dialog")).toContainText("使い方");
	});
});

test.describe("表示言語", () => {
	test("画面の文言はアプリ名と単位を除いてすべて日本語", async ({ page }) => {
		await selectFiles(page, 0, a);
		await expect(cells(page).nth(0).locator("img")).toBeVisible();
		const english = await page.evaluate(() => {
			const found = new Set<string>();
			// アプリ名、単位、キーの名前、ファイル形式は英字のままでよい
			const allowed = /Image Lattice|px|Esc|alt\+T|PNG|TIFF/g;
			const hasEnglish = (text: string) =>
				/[A-Za-z]{2,}/.test(text.replace(allowed, ""));
			const walker = document.createTreeWalker(
				document.body,
				NodeFilter.SHOW_TEXT,
			);
			while (walker.nextNode()) {
				const node = walker.currentNode;
				const text = node.textContent?.trim() ?? "";
				if (node.parentElement?.closest("script,style")) continue;
				if (hasEnglish(text)) found.add(text);
			}
			for (const el of Array.from(
				document.querySelectorAll("[aria-label],[placeholder],[title]"),
			)) {
				for (const attr of ["aria-label", "placeholder", "title"]) {
					const v = el.getAttribute(attr);
					if (v && hasEnglish(v)) found.add(`${attr}=${v}`);
				}
			}
			return [...found];
		});
		expect(english).toEqual([]);
		await expect(page.locator("html")).toHaveAttribute("lang", "ja");
	});
});

test.describe("画像の追加", () => {
	test("ファイルを選ぶとそのセルに入り、ファイル名がラベルになる", async ({
		page,
	}) => {
		await selectFiles(page, 1, a);
		await expect.poll(() => fileNames(page)).toEqual([null, "a.png"]);
		const cell = cells(page).nth(1);
		await expect(cell.locator("img")).toBeVisible();
		await expect(cell.getByRole("textbox")).toHaveValue("a");
		await expect(
			page.getByRole("button", { name: "書き出し", exact: true }),
		).toBeEnabled();
		// 画像が実際に読み込めている
		expect(
			await cell.locator("img").evaluate((el: HTMLImageElement) => ({
				w: el.naturalWidth,
				h: el.naturalHeight,
			})),
		).toEqual({ w: 200, h: 150 });
	});

	test("ファイルを選択 を押すとファイル選択が開く", async ({ page }) => {
		const chooser = page.waitForEvent("filechooser");
		await cells(page)
			.nth(0)
			.getByRole("button", { name: "ファイルを選択" })
			.click();
		const fc = await chooser;
		expect(fc.isMultiple()).toBe(true);
		await fc.setFiles(a);
		await expect.poll(() => fileNames(page)).toEqual(["a.png", null]);
	});

	test("複数ファイルを選ぶと空のセルを順に埋め、足りなければ行が増える", async ({
		page,
	}) => {
		await selectFiles(page, 0, [a, b, c]);
		await expect(cells(page)).toHaveCount(4);
		await expect
			.poll(() => fileNames(page))
			.toEqual(["a.png", "b.png", "c.png", null]);
		await expect(page.getByLabel("行数:")).toHaveValue("2");
	});

	test("セルに 1 ファイルをドロップするとそのセルに入る", async ({ page }) => {
		await dropFiles(
			page,
			cells(page).nth(1).getByText("画像をドロップ、または"),
			[a],
		);
		await expect(cells(page).nth(1).locator("img")).toBeVisible();
		await expect.poll(() => fileNames(page)).toEqual([null, "a.png"]);
	});

	test("グリッドの外に複数ファイルをドロップすると空のセルを埋める", async ({
		page,
	}) => {
		await dropFiles(page, page.locator(".grid").locator(".."), [a, b, c, d]);
		await expect(cells(page)).toHaveCount(4);
		await expect
			.poll(() => fileNames(page))
			.toEqual(["a.png", "b.png", "c.png", "d.png"]);
	});

	test("最大行数を超える分は破棄し、警告を出す", async ({ page }) => {
		await setNumber(page, "列数:", 1);
		const many = Array.from({ length: 12 }, (_, i) =>
			solidPng(`f${i}.png`, 20, 20, RED),
		);
		await dropFiles(page, page.locator(".grid").locator(".."), many);
		await expect(cells(page)).toHaveCount(10);
		await expect(page.getByLabel("行数:")).toHaveValue("10");
		await expect
			.poll(() => fileNames(page))
			.toEqual(Array.from({ length: 10 }, (_, i) => `f${i}.png`));
		await expect(
			page.getByText("2 個のファイルは破棄されました"),
		).toBeVisible();
	});

	test("「削除」で画像が消え、「書き出し」が押せなくなる", async ({ page }) => {
		await selectFiles(page, 0, a);
		await cells(page).nth(0).getByRole("button", { name: "削除" }).click();
		await expect.poll(() => fileNames(page)).toEqual([null, null]);
		await expect(
			page.getByRole("button", { name: "書き出し", exact: true }),
		).toBeDisabled();
	});
});

test.describe("ラベル", () => {
	test("ラベルを編集できる", async ({ page }) => {
		await selectFiles(page, 0, a);
		const label = cells(page).nth(0).getByRole("textbox");
		await label.fill("対照群");
		await expect(label).toHaveValue("対照群");
	});

	test("自動採番にすると手入力できなくなり、手入力に戻すと元のラベルが残っている", async ({
		page,
	}) => {
		await selectFiles(page, 0, a);
		const label = cells(page).nth(0).getByRole("textbox");
		await label.fill("自分のラベル");
		await choose(page, "種類:", "1,2,3,...");
		await expect(label).toBeDisabled();
		await choose(page, "種類:", "手入力");
		await expect(label).toBeEnabled();
		await expect(label).toHaveValue("自分のラベル");
	});
});

test.describe("並べ替え", () => {
	test("画像をつかんで動かすと順番が入れ替わる", async ({ page }) => {
		await setNumber(page, "列数:", 3);
		await selectFiles(page, 0, [a, b, c]);
		await expect
			.poll(() => fileNames(page))
			.toEqual(["a.png", "b.png", "c.png"]);
		await dragCell(page, 0, 2);
		await expect
			.poll(() => fileNames(page))
			.toEqual(["b.png", "c.png", "a.png"]);
	});

	test("後ろの画像を先頭へ動かせる", async ({ page }) => {
		await setNumber(page, "列数:", 3);
		await selectFiles(page, 0, [a, b, c]);
		await dragCell(page, 2, 0);
		await expect
			.poll(() => fileNames(page))
			.toEqual(["c.png", "a.png", "b.png"]);
	});

	test("ラベル欄をつかんでも並べ替えは始まらず、文字を選択できる", async ({
		page,
	}) => {
		await selectFiles(page, 0, [a, b]);
		const from = await cells(page).nth(0).getByRole("textbox").boundingBox();
		const to = await cells(page).nth(1).boundingBox();
		if (!from || !to) throw new Error("要素が見つかりません");
		await page.mouse.move(from.x + 10, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
			steps: 10,
		});
		await page.mouse.up();
		await expect.poll(() => fileNames(page)).toEqual(["a.png", "b.png"]);
	});
});

test.describe("グリッドの大きさ", () => {
	test("行数と列数を変えるとセルの数が変わる", async ({ page }) => {
		await setNumber(page, "行数:", 3);
		await setNumber(page, "列数:", 4);
		await expect(cells(page)).toHaveCount(12);
	});

	test("範囲外の値は 1 から 10 に丸められ、エラーを知らせる", async ({
		page,
	}) => {
		await setNumber(page, "行数:", 11);
		await expect(page.getByLabel("行数:")).toHaveValue("10");
		await expect(
			page.getByText("値は 10 以下である必要があります"),
		).toBeVisible();
		await setNumber(page, "行数:", 0);
		await expect(page.getByLabel("行数:")).toHaveValue("1");
	});

	test("画像が消える変更は確認され、「画像を保持」で列が広がる", async ({
		page,
	}) => {
		await selectFiles(page, 0, [a, b, c, d]);
		await expect(cells(page)).toHaveCount(4);
		await setNumber(page, "行数:", 1);
		const dialog = page.getByRole("dialog");
		await expect(dialog).toContainText("グリッドの変更を確認");
		await expect(dialog).toContainText("2個の画像が削除されます");
		await dialog.getByRole("button", { name: "画像を保持" }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByLabel("列数:")).toHaveValue("4");
		await expect
			.poll(() => fileNames(page))
			.toEqual(["a.png", "b.png", "c.png", "d.png"]);
	});

	test("確認で「削除」を選ぶと入りきらない画像が消える", async ({ page }) => {
		await selectFiles(page, 0, [a, b, c, d]);
		await expect(cells(page)).toHaveCount(4);
		await setNumber(page, "行数:", 1);
		await page
			.getByRole("dialog")
			.getByRole("button", { name: "削除" })
			.click();
		await expect(cells(page)).toHaveCount(2);
		await expect.poll(() => fileNames(page)).toEqual(["a.png", "b.png"]);
	});

	test("確認で「キャンセル」を選ぶと何も変わらず、入力欄も元に戻る", async ({
		page,
	}) => {
		await selectFiles(page, 0, [a, b, c, d]);
		await expect(cells(page)).toHaveCount(4);
		await setNumber(page, "行数:", 1);
		await page
			.getByRole("dialog")
			.getByRole("button", { name: "キャンセル" })
			.click();
		await expect(cells(page)).toHaveCount(4);
		await expect(page.getByLabel("行数:")).toHaveValue("2");
	});
});

test.describe("設定の保存", () => {
	test("設定は再読み込み後も残り、画像は残らない", async ({ page }) => {
		await setNumber(page, "間隔:", 25);
		await setNumber(page, "文字サイズ:", 36);
		await choose(page, "種類:", "A,B,C,...");
		await choose(page, "位置:", "画像の下");
		await selectFiles(page, 0, a);
		await expect(cells(page).nth(0).locator("img")).toBeVisible();

		await page.reload();

		await expect(page.getByLabel("間隔:")).toHaveValue("25");
		await expect(page.getByLabel("文字サイズ:")).toHaveValue("36");
		await expect(page.getByLabel("種類:")).toHaveText("A,B,C,...");
		await expect(page.getByLabel("位置:")).toHaveText("画像の下");
		await expect.poll(() => fileNames(page)).toEqual([null, null]);
	});
});
