# どわーwブラウザ

Scramjet + Wisp で動く Webプロキシ・ブラウザ（オリジナル実装）。
入口は数学学習サイト風ページで、共通パスワードを入れるとブラウザUIが開きます。

## 機能
- 複数タブ、アドレス/検索バー（DuckDuckGo既定、検索エンジン切替可）
- 戻る/進む/再読み込み、ブックマーク、履歴（端末内保存）
- YouTube / Reddit / Wikipedia / Google / GitHub 等のショートカット
- 内蔵ミニゲーム（スネーク / マージ2048 / ブロック崩し / 神経衰弱）
- テーマ切替、Cloak（タブタイトル偽装）ON/OFF
- localhost / プライベートIP / 直接IP への中継はブロック

## ローカル実行
```bash
npm install
DOWA_PASSWORD=好きなパスワード npm start
# http://localhost:8080
```
`DOWA_PASSWORD` 未設定だと認証なしで開きます（開発用）。本番では必ず設定してください。

## Render公開
このリポジトリを Render の Blueprint として読み込むと `render.yaml` の通りに
無料プランのWebサービスが作られます。`DOWA_PASSWORD` にはどわーwシリーズと
同じ共通パスワードを入れてください。

無料プランは無アクセスが続くとスリープし、次に開いたとき起動に
30秒〜1分ほどかかることがあります。

直接TCP接続ができないネットワークでは `UPSTREAM_PROXY=http://host:port`
を設定すると中継接続がHTTP CONNECT経由になります（通常は不要）。
