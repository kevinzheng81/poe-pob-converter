// node tools/test_rules.js — 倉庫分類規則：範例來回轉換與口語解析
const assert = require('assert');
const R = require('../docs/rules/rules.js');
const trim = s => s.split('\n').map(x => x.trim()).join('\n');

assert.strictEqual(trim(R.render(R.parse(R.EXAMPLE))), trim(R.EXAMPLE), '範例規則來回轉換要一模一樣');
assert.deepStrictEqual(R.lint(R.parse(R.EXAMPLE)), []);

const cases = {
  '未鑑定的稀有武器放第5頁': '=5\n@稀有度: 稀有&^未鑑定$&^每秒攻擊次數:',
  '未鑑定的稀有防具放5': '=5\n@稀有度: 稀有&^未鑑定$&!^每秒攻擊次數:&^插槽:',
  '有品質的藥劑放10頁': '=10\n@藥劑$&^品質:',
  '傳奇戒指放12頁': '=12\n@稀有度: 傳奇&戒指$\n@稀有度: 傳奇&之戒$',
  'POE2 14、15階地圖放15頁': '=15\n@換界石階級: 14$\n@換界石階級: 15$',
  '換界石和碑牌放16': '=16\n@換界石\n@碑牌',
  '八詞地圖放17頁': '=17\n@八方圖',
  '3前綴的地圖放18頁': '=18\n@3前綴',
  '2前綴3後綴地圖放18頁': '=18\n@2前綴&3後綴',
  '傳奇物品放到「傳奇」完全比對': '==傳奇$\n@稀有度: 傳奇',
  '16階地圖存3、4、6到9頁': '=3,4,6-9\n@（階級 16）$',
  '已鑑定的稀有珠寶先放9頁滿了放10頁': '=9,10\n@稀有度: 稀有&!^未鑑定&珠寶$',
  '物品等級74以上的稀有戒指放到雜物頁': '==雜物\n@稀有度: 稀有&戒指$&物品等級>=74\n@稀有度: 稀有&之戒$&物品等級>=74',
};
let n = 0;
for (const [say, want] of Object.entries(cases)) {
  const g = R.nlToGroups(say)[0].group;
  const got = R.render([{ notes: [], target: g.target, items: g.items }]);
  assert.strictEqual(got, want, say);
  assert.strictEqual(R.nlToGroups(say)[0].parsed.unknown, '', say + ' 不該有看不懂的字');
  n++;
}
assert.ok(R.lint([{ notes: [], target: '=5', items: [{ t: 'a&b&c&d&e&f&g&h&i' }] }]).length === 1, '超過 8 個條件要警告');
console.log('OK：範例來回轉換 + ' + n + ' 句口語');
