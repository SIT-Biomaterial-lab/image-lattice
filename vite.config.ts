/// <reference types="vitest" />
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
	base: "./",
	plugins: [tailwindcss()],
	build: {
		// フォントは文字の範囲ごとに細かく分かれている。小さいファイルを CSS に
		// 埋め込むと CSS が大きくなるので、必要な分だけ別ファイルで読み込ませる
		assetsInlineLimit: 0,
		rollupOptions: {
			onwarn(warning, defaultHandler) {
				if (
					warning.code === "MODULE_LEVEL_DIRECTIVE" &&
					typeof warning.message === "string" &&
					warning.message.includes('"use client"')
				) {
					return;
				}
				defaultHandler(warning);
			},
		},
	},
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	test: {
		globals: true,
		environment: "jsdom",
		setupFiles: ["./src/setupTests.ts"],
	},
});
