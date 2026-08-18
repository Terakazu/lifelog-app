// 新規ユーザーのスプレッドシート作成時に使うヘッダー構成。
// 列の並びはこの配列のインデックス順（0始まり）と一致する。
const HEADER_COLUMNS = [
  '区分',
  '週',
  '日付',
  '曜日',
  'あった / やった',
  '会った',
  '行った / 食べた',
  '思った',
  '週の終わりに',
  'メモ',
];

const COLUMN_INDEX = {};
HEADER_COLUMNS.forEach((name, idx) => {
  COLUMN_INDEX[name] = idx;
});

module.exports = { HEADER_COLUMNS, COLUMN_INDEX };
