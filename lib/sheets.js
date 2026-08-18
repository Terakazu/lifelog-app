const { google } = require('googleapis');
const { HEADER_COLUMNS, COLUMN_INDEX } = require('./template');

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

// 通常の問いかけ・手動記録で選べる記入先の列
const DAILY_ENTRY_COLUMNS = ['あった / やった', '会った', '行った / 食べた', '思った', 'メモ'];
const DEFAULT_DAILY_COLUMN = 'メモ';

function getIsoWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

function buildRow(values) {
  const row = new Array(HEADER_COLUMNS.length).fill('');
  Object.entries(values).forEach(([name, val]) => {
    const idx = COLUMN_INDEX[name];
    if (idx !== undefined) row[idx] = val;
  });
  return row;
}

// 新規ユーザー用にスプレッドシートを新規作成し、ヘッダー行を書き込む。
// 作成したユーザー自身のGoogleドライブ上に作られる。
async function createSpreadsheetForUser(auth, sheetName, title) {
  const sheets = google.sheets({ version: 'v4', auth });
  const createRes = await sheets.spreadsheets.create({
    requestBody: {
      properties: { title },
      sheets: [{ properties: { title: sheetName } }],
    },
  });
  const spreadsheetId = createRes.data.spreadsheetId;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [HEADER_COLUMNS] },
  });
  return spreadsheetId;
}

async function appendRow(auth, spreadsheetId, sheetName, row) {
  const sheets = google.sheets({ version: 'v4', auth });
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A:A`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

async function appendDailyEntry(auth, spreadsheetId, sheetName, text, column) {
  const targetColumn = DAILY_ENTRY_COLUMNS.includes(column) ? column : DEFAULT_DAILY_COLUMN;
  const now = new Date();
  const row = buildRow({
    区分: '日',
    週: getIsoWeekNumber(now),
    日付: formatDate(now),
    曜日: WEEKDAYS[now.getDay()],
    [targetColumn]: text,
  });
  await appendRow(auth, spreadsheetId, sheetName, row);
}

async function appendWeeklyEntry(auth, spreadsheetId, sheetName, text) {
  const now = new Date();
  const row = buildRow({
    区分: '週',
    週: getIsoWeekNumber(now),
    日付: formatDate(now),
    曜日: WEEKDAYS[now.getDay()],
    週の終わりに: text,
  });
  await appendRow(auth, spreadsheetId, sheetName, row);
}

module.exports = {
  createSpreadsheetForUser,
  appendDailyEntry,
  appendWeeklyEntry,
};
