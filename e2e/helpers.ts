import { expect, type Locator, type Page } from "@playwright/test";
import type { FilePayload, RGB } from "./fixtures";

/** グリッドのセル (並べ替えの単位) */
export const cells = (page: Page) => page.locator(".grid > div");

/** 各セルに入っている画像のファイル名。空のセルは null。 */
export async function fileNames(page: Page): Promise<(string | null)[]> {
	return cells(page).evaluateAll((els) =>
		els.map((el) => el.querySelector("img")?.getAttribute("alt") ?? null),
	);
}

/** 「ファイルを選択」から選んだのと同じ経路でファイルを渡す */
export async function selectFiles(
	page: Page,
	cellIndex: number,
	files: FilePayload | FilePayload[],
) {
	await cells(page)
		.nth(cellIndex)
		.locator("input[type=file]")
		.setInputFiles(files);
}

/** ファイルをドラッグ＆ドロップしたのと同じイベントを起こす */
export async function dropFiles(
	page: Page,
	target: Locator,
	files: FilePayload[],
) {
	const dataTransfer = await page.evaluateHandle(
		(payloads) => {
			const dt = new DataTransfer();
			for (const p of payloads) {
				const bytes = Uint8Array.from(atob(p.base64), (c) => c.charCodeAt(0));
				dt.items.add(new File([bytes], p.name, { type: p.mimeType }));
			}
			return dt;
		},
		files.map((f) => ({
			name: f.name,
			mimeType: f.mimeType,
			base64: f.buffer.toString("base64"),
		})),
	);
	await target.dispatchEvent("dragover", { dataTransfer });
	await target.dispatchEvent("drop", { dataTransfer });
}

/** 数値入力に値を入れて確定する */
export async function setNumber(page: Page, label: string, value: number) {
	const input = page.getByLabel(label);
	await input.fill(String(value));
	await input.press("Enter");
}

/** Radix の Select から項目を選ぶ */
export async function choose(page: Page, label: string, option: string) {
	await page.getByLabel(label).click();
	await page.getByRole("option", { name: option, exact: true }).click();
	// 一覧が閉じきる前は他の要素への入力が効かないことがあるので、閉じるのを待つ
	await expect(page.getByRole("listbox")).toBeHidden();
	await expect(page.getByLabel(label)).toHaveText(option);
	// 閉じた後、フォーカスが元のボタンに戻るまで待つ (戻る前に他へ入力すると取りこぼす)
	await expect(page.getByLabel(label)).toBeFocused();
}

/** セルのラベルを書き換え、反映されたことを確かめる */
export async function setLabel(page: Page, cellIndex: number, text: string) {
	const input = cells(page).nth(cellIndex).getByRole("textbox");
	await input.fill(text);
	await expect(input).toHaveValue(text);
}

/** セルをつかんで別のセルの上まで動かす */
export async function dragCell(page: Page, from: number, to: number) {
	const source = await cells(page).nth(from).locator("img").boundingBox();
	const target = await cells(page).nth(to).boundingBox();
	if (!source || !target) throw new Error("ドラッグ対象が見つかりません");
	await page.mouse.move(
		source.x + source.width / 2,
		source.y + source.height / 2,
	);
	await page.mouse.down();
	await page.mouse.move(
		target.x + target.width / 2,
		target.y + target.height / 2,
		{ steps: 12 },
	);
	await page.mouse.up();
	// dnd-kit はドラッグ直後の誤クリックを防ぐため、落としてから 50ms の間
	// クリックを無効にする。人の操作では起きない速さなので、その分だけ待つ。
	await page.waitForTimeout(150);
}

export type ExportedImage = {
	fileName: string;
	width: number;
	height: number;
	/** (x, y) の画素を [r, g, b, a] で返す */
	pixel: (x: number, y: number) => [number, number, number, number];
	/** 矩形の中で条件を満たす画素の数 */
	count: (
		rect: { x: number; y: number; w: number; h: number },
		test: (rgba: [number, number, number, number]) => boolean,
	) => number;
};

/** 書き出しダイアログから PNG をダウンロードし、画素を読めるようにして返す */
export async function exportPng(page: Page): Promise<ExportedImage> {
	await page.getByRole("button", { name: "書き出し", exact: true }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	const downloadPromise = page.waitForEvent("download");
	await page.getByRole("button", { name: "PNG をダウンロード" }).click();
	const download = await downloadPromise;
	const stream = await download.createReadStream();
	const chunks: Buffer[] = [];
	for await (const c of stream) chunks.push(c as Buffer);
	const png = Buffer.concat(chunks);

	// PNG のデコードはブラウザに任せる
	const decoded = await page.evaluate(async (base64) => {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const bitmap = await createImageBitmap(
			new Blob([bytes], { type: "image/png" }),
		);
		const canvas = document.createElement("canvas");
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("no 2d context");
		ctx.drawImage(bitmap, 0, 0);
		const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
		let binary = "";
		for (let i = 0; i < data.length; i += 0x8000) {
			binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
		}
		return { width: bitmap.width, height: bitmap.height, rgba: btoa(binary) };
	}, png.toString("base64"));

	await page.getByRole("button", { name: "閉じる" }).first().click();
	await expect(page.getByRole("dialog")).toBeHidden();

	const rgba = Buffer.from(decoded.rgba, "base64");
	const pixel = (x: number, y: number) => {
		if (x < 0 || y < 0 || x >= decoded.width || y >= decoded.height) {
			throw new Error(`画像の外です: (${x}, ${y})`);
		}
		const i = (y * decoded.width + x) * 4;
		return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]] as [
			number,
			number,
			number,
			number,
		];
	};
	return {
		fileName: download.suggestedFilename(),
		width: decoded.width,
		height: decoded.height,
		pixel,
		count: (rect, test) => {
			let n = 0;
			for (let y = rect.y; y < rect.y + rect.h; y++) {
				for (let x = rect.x; x < rect.x + rect.w; x++) {
					if (test(pixel(x, y))) n++;
				}
			}
			return n;
		},
	};
}

export const opaque = ([r, g, b]: RGB): [number, number, number, number] => [
	r,
	g,
	b,
	255,
];
export const TRANSPARENT: [number, number, number, number] = [0, 0, 0, 0];
export const WHITE: [number, number, number, number] = [255, 255, 255, 255];
export const isDark = ([r, g, b, a]: [number, number, number, number]) =>
	a > 200 && r < 80 && g < 80 && b < 80;
