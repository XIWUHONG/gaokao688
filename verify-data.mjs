/**
 * Optional data check: node verify-data.mjs
 * No dependencies. Reads words.json and the generated words.js.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const base = new URL('.', import.meta.url);
const wordsFile = fileURLToPath(new URL('words.json', base));
const jsFile = fileURLToPath(new URL('words.js', base));

const errors = [];
const words = JSON.parse(fs.readFileSync(wordsFile, 'utf8'));

function check(condition, message) {
  if (!condition) errors.push(message);
}

check(Array.isArray(words), 'words.json 必须是一个数组');
check(words.length === 688, '词条数量应为 688，实际为 ' + words.length);

const fields = ['id', 'page', 'freq', 'word', 'phonetic', 'meaning', 'mnemonic'];
const rowsWithAllFields = words.filter(function (word) {
  return fields.every(function (field) {
    return word[field] !== undefined && word[field] !== null && String(word[field]).trim() !== '';
  });
});
check(rowsWithAllFields.length === words.length, '存在缺少字段或字段为空的词条');

for (let i = 0; i < words.length; i += 1) {
  const word = words[i];
  check(word.id === i + 1, '序号不连续：第 ' + (i + 1) + ' 条是 #' + word.id);
  check(Number.isInteger(word.page) && word.page >= 1 && word.page <= 29, '# ' + word.id + ' 的 page 超出 1–29');
  check(Number.isInteger(word.freq) && word.freq >= 1, '# ' + word.id + ' 的 freq 不是正整数');
  fields.slice(3).forEach(function (field) {
    const value = word[field];
    check(typeof value === 'string', '# ' + word.id + ' 的 ' + field + ' 不是字符串');
    check(!/[\r\n\t]/.test(String(value)), '# ' + word.id + ' 的 ' + field + ' 含换行或制表符');
    check(String(value) === String(value).trim(), '# ' + word.id + ' 的 ' + field + ' 首尾有多余空白');
  });
}

for (let i = 1; i < words.length; i += 1) {
  check(words[i - 1].freq >= words[i].freq, '考频没有按从高到低排列：# ' + words[i - 1].id + ' → #' + words[i].id);
}

const pages = words.map(function (word) { return word.page; });
const pageSet = new Set(pages);
check(pageSet.size === 29, '页码应覆盖 1–29，实际覆盖 ' + pageSet.size + ' 页');
for (let p = 1; p <= 29; p += 1) {
  check(pageSet.has(p), '缺少第 ' + p + ' 页的词条');
}

const uniqueWords = new Set(words.map(function (word) { return word.word; }));
check(uniqueWords.size === 688, '词条中存在重复的 word，唯一数量为 ' + uniqueWords.size);
const uniqueIds = new Set(words.map(function (word) { return word.id; }));
check(uniqueIds.size === 688, '词条中存在重复的 id');

// Compare words.json with the offline words.js used by index.html.
const jsContext = { window: {} };
vm.runInNewContext(fs.readFileSync(jsFile, 'utf8'), jsContext);
const jsWords = jsContext.window.WORDS;
check(Array.isArray(jsWords), 'words.js 没有导出 window.WORDS 数组');
check(JSON.stringify(jsWords) === JSON.stringify(words), 'words.js 与 words.json 内容不一致，请重新生成 words.js');

if (errors.length) {
  console.error('数据校验失败：');
  errors.slice(0, 20).forEach(function (error) { console.error(' - ' + error); });
  if (errors.length > 20) console.error(' … 共 ' + errors.length + ' 个问题');
  process.exit(1);
}

const frequencies = words.map(function (word) { return word.freq; });
console.log('数据校验通过');
console.log('  词条：' + words.length + ' 条（序号 1–' + words[words.length - 1].id + '）');
console.log('  页码：' + pageSet.size + ' 页（每页均有词条）');
console.log('  考频：' + Math.max.apply(null, frequencies) + ' → ' + Math.min.apply(null, frequencies) + '，从高到低排列');
console.log('  唯一单词：' + uniqueWords.size + ' 个');
console.log('  words.js：与 words.json 完全一致');
