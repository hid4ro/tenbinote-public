# Tenbinote（転職先の比較ノート）

転職先を項目ごとの点数で比べるアプリです。

| | |
|---|---|
| アプリ | https://tenbinote.vercel.app/ |
| 作品ページ | https://hiromu-works.vercel.app/P06.html （操作できるデモと、使い方・仕組みの説明） |
| 作り方 | 何を作るかと、できたものの確認は自分で受け持ち、設計・実装は生成AIに依頼しました。 |
| このリポジトリ | 公開用コピーです。履歴は1つのコミットにまとめています。 |

## できること

- 候補の会社に、同じ6つの軸で点数を付けて並べます。軸の重みを変えると順位が入れ替わります。
- 選考の段階と次の予定、面接の準備を会社ごとに持てます。今日やることがいちばん上に出ます。
- 求人票の文章を貼ると、項目に整理して候補に追加します。

## 起動とビルド

- `npm ci` → `npm run dev`
- 通常利用は `/`。初回は使い方が開き、データは端末に保存されます。
- ポートフォリオの埋め込みは `/?mode=demo`。専用のデモ用アカウントとサンプルが開きます。通常利用に切り替える場合は、設定の案内にある「アプリを開く」から新しいタブを開いてください。
- `npm test`、`npm run typecheck`、`npm run build`
- Vercel は Framework Preset を Vite、Build Command を `npm run build`、Output Directory を `dist` に設定します。PWA を手元で確認するにはビルド後に `npm run preview` を実行します。

## 環境変数と接続

- `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`（Publishable / anon key）。Supabase プロジェクトで `supabase/schema.sql` と `supabase/attachments.sql` を実行します。Supabase の Authentication → Providers で Google と GitHub を有効にし、Redirect URLs に配信先を追加する。添付先は会社カードの「端末の添付ファイル」「クラウドの添付ファイル」で選べます。
- `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_AI_TOKEN` は Vercel のサーバー環境変数に設定します。同意を得た求人票の文章を、同一オリジンの `/api/organize` から Cloudflare Workers AI に送ります。AIが使えない場合は端末で整理し、デモではAIに送信しません。
- ポートフォリオ側では P06 の iframe とトップの `data-demo` に `?mode=demo` を付けます。「アプリを開く」はクエリなしの URL を別タブで開きます。
