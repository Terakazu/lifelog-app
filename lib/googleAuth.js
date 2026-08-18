const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');
const users = require('./users');

const CREDENTIALS_PATH = path.join(__dirname, '..', 'credentials.json');

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'openid',
];

function loadClientInfo() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error('credentials.json が見つかりません。README の手順に従って配置してください。');
  }
  const raw = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf-8'));
  const key = raw.web || raw.installed;
  if (!key) throw new Error('credentials.json の形式が不正です');
  return key;
}

// config.publicUrl（例: http://localhost:3000 や Tailscale FunnelのURL）を元に
// リダイレクトURIを組み立てる。Google Cloud側の「承認済みのリダイレクトURI」に
// 完全一致するURLを登録しておく必要がある。
function createOAuth2Client(config) {
  const { client_id, client_secret } = loadClientInfo();
  const redirectUri = `${config.publicUrl}/oauth2callback`;
  return new google.auth.OAuth2(client_id, client_secret, redirectUri);
}

function startAuthFlow(config) {
  const client = createOAuth2Client(config);
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });
}

// 認可コードをトークンに交換し、Googleのユーザー情報も取得して返す。
// ユーザーごとのファイル保存はしない（呼び出し側で行う）。
async function exchangeCode(config, code) {
  const client = createOAuth2Client(config);
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: client });
  const { data: profile } = await oauth2.userinfo.get();

  return { tokens, profile }; // profile: { id, email, name, ... }
}

// 保存済みのユーザートークンから認証済みクライアントを作る。
// トークンがリフレッシュされたら自動でそのユーザーのファイルに書き戻す。
function getAuthClientForUser(config, userId) {
  const user = users.getUser(userId);
  if (!user) {
    throw new Error('ユーザー情報が見つかりません。再度ログインしてください。');
  }
  const client = createOAuth2Client(config);
  client.setCredentials(user.tokens);
  client.on('tokens', (newTokens) => {
    users.updateUserTokens(userId, newTokens);
  });
  return client;
}

// exchangeCode 直後、まだファイル保存前のトークンから一時的な認証クライアントを作る
// （初回ログイン時にユーザー専用スプレッドシートを作成するために使う）
function getAuthClientFromTokens(config, tokens) {
  const client = createOAuth2Client(config);
  client.setCredentials(tokens);
  return client;
}

module.exports = {
  startAuthFlow,
  exchangeCode,
  getAuthClientForUser,
  getAuthClientFromTokens,
};
