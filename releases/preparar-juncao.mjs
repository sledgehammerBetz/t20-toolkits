/**
 * Prepara uma cópia do módulo para o esbuild juntar tudo num arquivo só (chamado por pacote.sh; não vai no pacote).
 * Uso: node releases/preparar-juncao.mjs <pasta da cópia>
 *
 * O esbuild só enxerga `import('./x.js')` com o caminho escrito. api.js guarda o caminho numa variável
 * (`import(path)`, para carregar cada módulo só quando a função é usada); aqui essa chamada vira uma tabela com os caminhos que o
 * próprio arquivo cita. O código do repositório não muda.
 *
 * Para com erro se algum caminho citado não existir ou se sobrar um import() que o esbuild não saberia juntar.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
if (!root) { console.error('Uso: node releases/preparar-juncao.mjs <pasta>'); process.exit(1); }
const files = fs.readdirSync(path.join(root, 'scripts'), { recursive: true }).map(f => path.join(root, 'scripts', f)).filter(f => f.endsWith('.js'));
const errors = [];

for (const file of files) {
  let code = fs.readFileSync(file, 'utf8');
  if (!/\bimport\(path\)/.test(code)) continue;
  const cited = [...new Set([...code.matchAll(/(['"`])(\.\.?\/[\w./-]+\.js)\1/g)].map(m => m[2]))];
  for (const c of cited) if (!fs.existsSync(path.resolve(path.dirname(file), c))) errors.push(`${file}: ${c} não existe.`);
  code = code.replace(/\bimport\(path\)/g, 'T20TK_MODULOS[path]()');
  code += `\nconst T20TK_MODULOS = {\n${cited.map(c => `  '${c}': () => import('${c}')`).join(',\n')}\n};\n`;
  fs.writeFileSync(file, code);
}
for (const file of files) {
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/\bimport\(\s*(?!['"])[^)]*\)/g)) errors.push(`${file}: ${m[0]} tem caminho em variável; use import('./arquivo.js') ou a variável "path", como em api.js.`);
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
