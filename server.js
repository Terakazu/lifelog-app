const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cron = require('node-cron');

const { startAuthFlow, exchangeCode, getAuthClientForUser, getAuthClientFromTokens } = require('./lib/googleAuth');
const { createSpreadsheetForUser, appendDailyEntry, appendWeeklyEntry } = require('./lib/sheets');
const users = require('./lib/users');
const { getSessionSecret } = require('./lib/sessionSecret');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf-8'));

// 単一ユーザー版から複数ユーザー版への移行用。
// このファイルがあり、かつまだ誰もログインしていない状態なら、
// 一番最初にログインした人にこの既存スプレッドシートを引き継がせる
// （新規スプレッドシートを自動作成しない）。
const LEGACY_SPREADSHEET_PATH = path.join(__dirname, 'legacy-spreadsheet.json');
function takeLegacySpreadsheetIdIfFirstUser() {
  const usersDir = path.join(__dirname, 'data', 'users');
  const hasAnyUser = fs.existsSync(usersDir) && fs.readdirSync(usersDir).some((f) => f.endsWith('.json'));
  if (hasAnyUser || !fs.existsSync(LEGACY_SPREADSHEET_PATH)) return null;
  const { spreadsheetId } = JSON.parse(fs.readFileSync(LEGACY_SPREADSHEET_PATH, 'utf-8'));
  return spreadsheetId || null;
}

const app = express();
const isHttps = config.publicUrl.startsWith('https://');
app.set('trust proxy', 1); // Tailscale Funnel等のリバースプロキシ配下で secure cookie を機能させるため

app.use(express.json());
app.use(
  session({
    secret: getSessionSecret(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: isHttps,
      maxAge: 1000 * 60 * 60 * 24 * 30, // 30日
    },
  })
);
app.use(express.static(path.join(__dirname, 'public')));

// { res, userId } のリストとして接続中のSSEクライアントを保持
let sseClients = [];

function broadcast(event) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  sseClients.forEach((c) => c.res.write(payload));
}

app.get('/events', (req, res) => {
  if (!req.session.userId) {
    res.status(401).end();
    return;
  }
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders();
  const client = { res, userId: req.session.userId };
  sseClients.push(client);
  req.on('close', () => {
    sseClients = sseClients.filter((c) => c !== client);
  });
});

app.get('/api/status', (req, res) => {
  if (!req.session.userId) {
    return res.json({ authenticated: false });
  }
  const user = users.getUser(req.session.userId);
  if (!user) {
    return res.json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    email: user.email,
    name: user.name,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${user.spreadsheetId}/edit`,
  });
});

app.get('/auth', (req, res) => {
  try {
    const url = startAuthFlow(config);
    res.redirect(url);
  } catch (e) {
    res.status(500).send(e.message);
  }
});

app.get('/oauth2callback', async (req, res) => {
  try {
    const { tokens, profile } = await exchangeCode(config, req.query.code);
    const userId = profile.id;

    let user = users.getUser(userId);
    if (!user) {
      // 初回ログイン: 移行対象の既存シートがあればそれを引き継ぎ、なければ新規作成する
      const legacySpreadsheetId = takeLegacySpreadsheetIdIfFirstUser();
      let spreadsheetId = legacySpreadsheetId;
      if (!spreadsheetId) {
        const tempAuth = getAuthClientFromTokens(config, tokens);
        spreadsheetId = await createSpreadsheetForUser(tempAuth, config.sheetName, 'LifeLog（自動作成）');
      }
      user = {
        id: userId,
        email: profile.email,
        name: profile.name,
        spreadsheetId,
        tokens,
      };
    } else {
      user.tokens = { ...user.tokens, ...tokens };
      user.email = profile.email;
      user.name = profile.name;
    }
    users.saveUser(userId, user);

    req.session.userId = userId;
    res.redirect('/');
  } catch (e) {
    console.error(e);
    res.status(500).send('認証に失敗しました: ' + e.message);
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/');
  });
});

app.post('/api/entry', async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'ログインしていません' });
  }
  const { text, kind, column } = req.body;
  if (!text || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }
  try {
    const user = users.getUser(req.session.userId);
    const auth = getAuthClientForUser(config, req.session.userId);
    if (kind === 'weekly') {
      await appendWeeklyEntry(auth, user.spreadsheetId, config.sheetName, text.trim());
    } else {
      await appendDailyEntry(auth, user.spreadsheetId, config.sheetName, text.trim(), column);
    }
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

function main() {
  config.dailyPromptHours.forEach((hour) => {
    cron.schedule(
      `0 ${hour} * * *`,
      () => {
        broadcast({ type: 'prompt', kind: 'daily', message: 'この3時間、何がありましたか？' });
      },
      { timezone: 'Asia/Tokyo' }
    );
  });

  cron.schedule(
    config.weeklyPromptCron,
    () => {
      broadcast({ type: 'prompt', kind: 'weekly', message: '今週1週間を振り返ってみましょう' });
    },
    { timezone: 'Asia/Tokyo' }
  );

  app.listen(config.port, () => {
    console.log(`Lifelog app running at ${config.publicUrl} (port ${config.port})`);
  });
}

main();
