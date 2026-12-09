# 青色確定申告用 記帳アプリ

業務委託1社からの報酬、交通費、減価償却費に絞った青色申告用の記帳アプリです。
青色申告特別控除65万円、源泉徴収、親の扶養ライン、自分の所得税ゼロライン、地方公務員共済組合の社保扶養ラインを確認できます。

## 起動

```bash
npm install
npm run dev
```

Next.js 単体の確認は `http://localhost:3000` で行えます。
保存処理は Electron preload が公開する `window.db` を使うため、通常のブラウザだけで開いた場合は保存できません。

## データ保存

Supabase は使いません。データは Electron IPC 経由で SQLite に保存します。
renderer 側は `window.db` に次の API がある前提です。

- `loadSettings()`
- `saveSettings(settings)`
- `loadTransactions(fiscalYear)`
- `createTransaction({ transaction, journalEntries })`
- `deleteTransaction(id)`

## 主な機能

- 報酬入金、交通費、減価償却費の3プリセット入力
- 源泉徴収税額と請求総額の自動計算
- 仕訳帳の月次フィルタと行クリック削除
- 年間サマリーと扶養・所得税・社保ラインの進捗バー
- jsPDF による確定申告用転記メモ PDF 出力

## 検証

```bash
npm run lint
npm run build
```
