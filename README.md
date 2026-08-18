# ライフログアプリ

8, 11, 14, 17, 20, 23時に問いかけて、自由記述の内容をGoogleスプレッドシートに自動記録するアプリです。日曜21時には週の振り返りも別枠で問いかけます。

Googleアカウントでログインした人ごとに、専用のスプレッドシート「LifeLog」が自動作成されます（複数人での利用に対応）。

## 全体構成

- Node.js + Express の常駐Webアプリ
- ログインはGoogle OAuth。ユーザーごとのトークンは `data/users/<id>.json` に保存
- 記録先はSheets API経由で、そのユーザー自身のGoogleドライブに作られたスプレッドシート
- 問いかけは `node-cron` によるスケジューラ→SSE(Server-Sent Events)でブラウザに配信→ブラウザ通知＋画面ポップアップ

## セットアップ

### 1. Google Cloud で OAuth クライアントを作成する

1. https://console.cloud.google.com/ でプロジェクトを作成（既存プロジェクトでも可）
2. 「APIとサービス」→「ライブラリ」で **Google Sheets API** を有効化
3. 「APIとサービス」→「OAuth同意画面」で以下を設定
   - テストユーザーに、使う人全員のGoogleアカウントのメールアドレスを追加（最大100人まで。審査は不要）
   - スコープに以下を追加
     - `.../auth/spreadsheets`
     - `.../auth/userinfo.email`
     - `.../auth/userinfo.profile`
     - `openid`
4. 「APIとサービス」→「認証情報」→「認証情報を作成」→「OAuthクライアントID」
   - アプリケーションの種類: **ウェブ アプリケーション**
   - 承認済みのリダイレクトURI: 実際に公開するURL + `/oauth2callback`（例: `http://localhost:3000/oauth2callback`。外部公開する場合はそのURLも追加）
5. 作成後、JSONをダウンロードし `credentials.json` という名前でこのフォルダ直下に置く（Gitにはコミットしない）

### 2. 依存パッケージのインストール

```bash
npm install
```

### 3. `config.json` を編集

```json
{
  "publicUrl": "http://localhost:3000",
  "port": 3000,
  "sheetName": "メイン",
  "dailyPromptHours": [8, 11, 14, 17, 20, 23],
  "weeklyPromptCron": "0 21 * * 0"
}
```

- `publicUrl`: 実際にアクセスするURL（ローカルなら `http://localhost:3000`、外部公開するならそのURL）。OAuthクライアントのリダイレクトURIと一致させる
- `sheetName`: 新規作成されるスプレッドシートのタブ名（変更しなくてOK）

### 4. 起動

```bash
npm run dev
```

`http://localhost:3000`（または`publicUrl`）をブラウザで開き、「Googleでログイン」から認証してください。初回ログイン時に、そのユーザー専用のスプレッドシート「LifeLog（自動作成）」が自動生成されます。

ブラウザ通知の許可を求められたら許可してください。タブを開いたままにしておくと、指定時刻に通知・音・ポップアップで問いかけが届きます（詳しくは `public/app.js` 参照）。タブを閉じていても「今すぐ記録する」「週の振り返りを書く」ボタンからいつでも手動で記録できます。

## 記録される内容

スプレッドシートの列構成:

```
区分 | 週 | 日付 | 曜日 | あった / やった | 会った | 行った / 食べた | 思った | 週の終わりに | メモ
```

- 通常の問いかけ・手動記録: 区分=「日」、週番号・日付・曜日は自動算出。記入先の列（あった/やった・会った・行った/食べた・思った・メモ）は入力時に選択可能（デフォルトは「メモ」）
- 週の振り返り: 区分=「週」、内容は「週の終わりに」列に記録

## 複数人で使う・外部に公開する場合

自宅PCなどを常時起動サーバーとして、複数人がそれぞれ自分のGoogleアカウントでログインして使う構成にできます。

### Tailscale Funnelで公開する

ルーターのポート開放なしに、無料でHTTPS付きの固定URLを発行できます。

```bash
tailscale funnel --bg 3000
```

`--bg` を付けることで、ターミナルを閉じても設定が保持されます。発行されたURL（`https://xxxx.xxxx.ts.net`）を `config.json` の `publicUrl` に設定し、Google CloudのOAuthクライアントのリダイレクトURIにも `https://xxxx.xxxx.ts.net/oauth2callback` を追加してください。

### pm2で常駐化する

ターミナルを閉じたりPCを再起動したりしても自動で立ち上がるようにします。

```bash
npm install -g pm2 pm2-windows-startup
cd lifelog-app
pm2 start server.js --name lifelog-app
pm2-startup install
pm2 save
```

コード変更後の反映は `pm2 restart lifelog-app` で行います。

## 注意

- `credentials.json` と `data/`（ユーザーごとのトークン・スプレッドシートID）は個人の認証情報です。`.gitignore` でコミット対象外になっています
- PCがスリープ中、またはブラウザタブを閉じている間は通知が届きません。サーバー（PC）が起動している必要があります
