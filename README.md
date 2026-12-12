# Image Lattice

Image Lattice は、ブラウザ上で画像を格子（グリッド）に配置・編集し、ラベル付けや並べ替えを行った上で1枚の PNG に合成してダウンロードできる軽量なツールです。

## 概要

行数・列数を指定してグリッドを生成し、各セルに画像をドラッグ＆ドロップまたはファイル選択で追加できます。セル内の画像をドラッグして入れ替えたり、ラベルを編集したりできます。TIFF ファイルの読み込みもサポートしており、最終的にグリッド全体を 1 枚の PNG としてダウンロードできます。

## 主な機能

- 行×列で定義するグリッドの生成
- 各セルへの画像追加（ドラッグ＆ドロップ / ファイル選択）
- セルごとのラベル編集
- セルの並べ替え（ドラッグ操作）
- TIFF 画像の読み取り（`utif` を利用してデコード）
- 画像の削除や複数ファイルの一括配置
- グリッドを合成して PNG としてエクスポート

## 技術スタック

- フロントエンド: Vite + React + TypeScript
- ドラッグ＆ドロップ: @dnd-kit/core / @dnd-kit/sortable
- スタイリング: Tailwind CSS
- UIコンポーネント: shadcn/ui
- TIFF デコード: utif
- トースト/通知: sonner
- テスト: Vitest

## 主要ファイル

- `src/components/Grid.tsx` — グリッド表示、セル描画、DnD のハンドリング、ファイル読み込み（TIFF と標準画像）
- `src/components/NumericInput.tsx` — 数値入力コンポーネント（整数モード、最小/最大、負数拒否などをサポート）
- `src/components/ExportDialog.tsx` — グリッド合成・ダウンロード UI
- `src/components/ui/*` — 再利用可能な UI コンポーネント（Input, Button など）
- `src/lib/utils.ts` / `src/types/cell.ts` — ユーティリティ関数と型定義

## データ契約（簡易）

- CellItem: `id: string` が必須。画像がある場合は `src`（blob/data URL）、`fileName`、`width`、`height`、`label` を持つことが想定されます。
- グリッドは `rows`, `cols`, `cells: CellItem[]` を親から受け取り、`updateCell`/`replaceCells` で状態を更新します。

## ユーザーフロー

1. 行数と列数を指定してグリッドを生成
2. セルに画像をドラッグ＆ドロップ、または「ファイルを選択」で追加
3. ラベルを編集したり、セル同士をドラッグして並べ替え
4. 「書き出し」のダイアログから PNG を生成・ダウンロード

## 公開先

https://sit-biomaterial-lab.github.io/image-lattice/

インストール不要で、ブラウザで開けばそのまま使えます。画像はブラウザ内だけで処理され、サーバーには送信されません。

## 開発 / ビルド / テスト

### 必要なもの

- Node.js 22 以上（`.nvmrc` にバージョンを書いてあります。nvm などを使っている場合は `nvm use` で揃います）
- npm（Node.js に同梱）

### セットアップ

```bash
git clone https://github.com/SIT-Biomaterial-lab/image-lattice.git
cd image-lattice
npm ci
npm run dev
```

`npm run dev` で表示される URL（通常は http://localhost:5173 ）をブラウザで開きます。

### よく使うコマンド

| コマンド                | 内容                                         |
| ----------------------- | -------------------------------------------- |
| `npm run dev`           | 開発サーバを起動                             |
| `npm run build`         | プロダクションビルド（`dist/` に出力）       |
| `npm run preview`       | ビルド結果をローカルで確認                   |
| `npm test`              | テスト（Vitest）を1回実行                    |
| `npm run test:watch`    | ファイル変更を監視してテスト                 |
| `npm run test:coverage` | カバレッジつきでテスト（基準を下回ると失敗） |
| `npm run test:e2e`      | 実ブラウザでの E2E テスト（Playwright）      |
| `npm run lint`          | Biome による lint とフォーマットのチェック   |
| `npm run lint:fix`      | lint とフォーマットを自動修正                |
| `npm run tsc`           | 型チェック                                   |

テストファイルは `src/**/__tests__/*.test.tsx` に置きます。

カバレッジの基準（行・文・関数 95%、分岐 80%）は `vitest.config.ts` にあり、CI でも確認します。jsdom には canvas の実装がないため、描画のテストは `src/components/__tests__/__mock__/mockCanvas.ts` の偽のコンテキストで描画命令（どこに何を描いたか）を記録して検証しています。

### E2E テスト

`e2e/` に Playwright のテストがあります。本番と同じビルド結果を Chromium で開き、画像の追加、並べ替え、ラベル、行数と列数の変更、PNG の書き出しまでを実際に操作して確かめます。書き出した PNG はデコードして、画像の位置と色を画素単位で検証します。

初回だけブラウザのインストールが必要です。

```bash
npx playwright install chromium
npm run test:e2e
```

テスト用の画像は `e2e/fixtures.ts` が実行時に生成するので、画像ファイルはリポジトリに置いていません。操作を見ながら確認したいときは `npm run test:e2e:ui` を使います。

## ブランチ運用とデプロイ

- `develop`: 開発用のブランチです。作業ブランチを `develop` から切り、Pull Request を `develop` に出します。
- `main`: 公開用のブランチです。`develop` から Pull Request でマージします。
- `main` に push されると、GitHub Actions（`.github/workflows/deploy-pages.yml`）が自動でビルドし、GitHub Pages に公開します。`main` へのマージはそのまま公開になるので注意してください。
- `main` と `develop` への push と Pull Request では、lint・フォーマット・型チェック・テスト・E2E テストが CI で実行されます。Pull Request を出す前に `npm run lint`、`npm run tsc`、`npm test` を手元で通しておくとスムーズです。
- 依存パッケージの更新は Dependabot が月に1回 `develop` 宛ての Pull Request を作ります。

## 注意点 / 改善案

- 大きな TIFF や大量の画像を扱うとメモリ消費が増えるため、必要に応じてダウンサンプリングやストリーミング処理を検討してください。
- DnD の挙動は `@dnd-kit` に依存しているため、モバイルでの操作性（タッチ）を検証・改善することを推奨します。
- blob URL を使う箇所では不要になったら `URL.revokeObjectURL` で解放していますが、漏れがないか確認してください。

## ライセンス

[MIT License](./LICENSE)
