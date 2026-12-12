import { vi } from "vitest";

export type DrawCall = { op: string; args: unknown[]; state: CtxState };
type CtxState = { fillStyle: string; font: string; textBaseline: string };

/**
 * jsdom には canvas の実装がないので、描画命令を記録する偽のコンテキストを差し込む。
 * 返り値の `calls` に drawImage / fillText / fillRect が呼ばれた順に入る。
 */
export function installMockCanvas(textWidth = 100) {
	const calls: DrawCall[] = [];
	const originalGetContext = HTMLCanvasElement.prototype.getContext;
	const originalToBlob = HTMLCanvasElement.prototype.toBlob;

	const makeCtx = () => {
		const ctx = {
			fillStyle: "",
			font: "",
			textBaseline: "",
			clearRect: vi.fn(),
			measureText: vi.fn(() => ({ width: textWidth })),
		} as Record<string, unknown>;
		for (const op of ["drawImage", "fillText", "fillRect"]) {
			ctx[op] = (...args: unknown[]) => {
				calls.push({
					op,
					args,
					state: {
						fillStyle: ctx.fillStyle as string,
						font: ctx.font as string,
						textBaseline: ctx.textBaseline as string,
					},
				});
			};
		}
		return ctx;
	};

	const contexts = new WeakMap<HTMLCanvasElement, unknown>();
	HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
		if (!contexts.has(this)) contexts.set(this, makeCtx());
		return contexts.get(this);
	} as unknown as typeof HTMLCanvasElement.prototype.getContext;

	const toBlob = vi.fn((cb: BlobCallback) =>
		cb(new Blob(["png"], { type: "image/png" })),
	);
	HTMLCanvasElement.prototype.toBlob =
		toBlob as unknown as typeof HTMLCanvasElement.prototype.toBlob;

	return {
		calls,
		toBlob,
		restore() {
			HTMLCanvasElement.prototype.getContext = originalGetContext;
			HTMLCanvasElement.prototype.toBlob = originalToBlob;
		},
	};
}

/**
 * `src` に "blob:<name>#<w>x<h>" を渡すと、その寸法で読み込み済みになる偽の Image。
 */
export function installMockImage() {
	const Original = globalThis.Image;
	class FakeImage {
		naturalWidth = 0;
		naturalHeight = 0;
		private _src = "";
		get src() {
			return this._src;
		}
		set src(v: string) {
			this._src = v;
			const m = /#(\d+)x(\d+)$/.exec(v);
			if (m) {
				this.naturalWidth = Number(m[1]);
				this.naturalHeight = Number(m[2]);
			}
		}
		decode() {
			return Promise.resolve();
		}
	}
	globalThis.Image = FakeImage as unknown as typeof Image;
	return {
		restore() {
			globalThis.Image = Original;
		},
	};
}
