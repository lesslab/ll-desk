// Wraps static JSX text in the staff views with tr(), so upstream merges can be re-translated by running:
//   node scripts/ui-i18n-wrap.cjs   (set TS_PATH to a typescript@5 install; idempotent)
const ts = require(process.env.TS_PATH || 'typescript'), fs = require('fs'), path = require('path');
const ATTR = /^(placeholder|title|aria-label|alt|label|data-confirm|confirm|hint|desc|description|subtitle|heading)$/;
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').replace(/&amp;/g, '&');
// The whitespace rule JSX applies to text.
const cook = (s) => {
  const lines = s.split(/\r\n|\n|\r/);
  return lines.map((l, i) => {
    if (i > 0) l = l.replace(/^[ \t]+/, '');
    if (i < lines.length - 1) l = l.replace(/[ \t]+$/, '');
    return l;
  }).filter(Boolean).join(' ');
};
for (const dir of ['src/views', 'src/routes']) for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith('.tsx') || /public|csat|icons/.test(f)) continue;
  const file = path.join(dir, f), src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, 99, true, 4), edits = [];
  const walk = (n) => {
    if (ts.isJsxText(n)) {
      const v = decode(cook(src.slice(n.pos, n.end)));
      if (/[A-Za-z]{2}/.test(v)) edits.push([n.pos, n.end, `{tr(${JSON.stringify(v)})}`]);
    } else if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer) && ATTR.test(n.name.getText()) && /[A-Za-z]{2}/.test(n.initializer.text)) {
      edits.push([n.initializer.getStart(), n.initializer.end, `{tr(${JSON.stringify(decode(n.initializer.text))})}`]);
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  if (!edits.length) continue;
  let out = src;
  for (const [a, b, t] of edits.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + t + out.slice(b);
  if (!/\btr \} from '..\/lib\/uilang'|\{ tr \} from/.test(out)) out = `import { tr } from '../lib/uilang';\n` + out;
  fs.writeFileSync(file, out);
  console.log(file, edits.length);
}
