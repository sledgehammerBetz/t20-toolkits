#!/bin/sh
# Prepara um lançamento: troca a versão no module.json e em scripts/constants.js e gera o zip que o Foundry baixa.
# Uso (Git Bash, na raiz do repositório):  sh releases/pacote.sh 0.15.0-beta.1
# Precisa do Node.js (o npx baixa o esbuild na primeira vez).
# Depois: commit, MR e merge na main. O botão de atualizar do Foundry lê o module.json da main
# e baixa o zip apontado em "download"; sem versão nova na main ninguém recebe atualização.
set -e
ESBUILD=0.25.12 # versão fixa: o mesmo código gera sempre o mesmo pacote
v="$1"
[ -n "$v" ] || { echo "Uso: sh releases/pacote.sh <versão>"; exit 1; }
cd "$(git rev-parse --show-toplevel)"
sed -i -E "s|(\"version\": \")[^\"]+|\1$v|; s|(releases/t20-toolkit-)[^\"]+(\.zip)|\1$v\2|" module.json
# A versão que o módulo mostra (Início, relato de problema, game.t20Toolkit.version) vem desta constante.
sed -i -E "s|(MODULE_VERSION = \")[^\"]+|\1$v|" scripts/constants.js
git add module.json scripts/constants.js
# O zip sai do índice do git: só entra o que está versionado (sem tests, docs e releases).
# No pacote, scripts/ vira um arquivo só (main.js) e o mapa dele (main.js.map, com o qual o F12 mostra o arquivo
# original): quem entra no mundo faz um pedido em vez de centenas. O repositório e os testes seguem com os arquivos separados.
command -v npx >/dev/null || { echo "Falta o Node.js (https://nodejs.org), que junta os arquivos do pacote."; exit 1; }
tree="$(git write-tree)"
tmp="$(git rev-parse --git-dir)/t20-pacote"
rm -rf "$tmp"; mkdir -p "$tmp/fonte"
trap 'rm -rf "$tmp"' EXIT
git archive --format=tar -o "$tmp/fonte.tar" "$tree" scripts
(cd "$tmp/fonte" && tar xf ../fonte.tar)
node releases/preparar-juncao.mjs "$tmp/fonte"
npx --yes "esbuild@$ESBUILD" "$tmp/fonte/scripts/toolkit/main.js" --bundle --format=esm --target=es2022 --charset=utf8 \
  --keep-names --sourcemap --log-level=warning "--outfile=$tmp/scripts/toolkit/main.js"
# Árvore do pacote: a do índice, com scripts/ trocado pelos dois arquivos (num índice à parte; o seu não muda).
export GIT_INDEX_FILE="$tmp/index"
git read-tree "$tree"
git rm -r -q --cached scripts
for f in main.js main.js.map; do
  git update-index --add --cacheinfo "100644,$(git hash-object -w --no-filters "$tmp/scripts/toolkit/$f"),scripts/toolkit/$f"
done
tree="$(git write-tree)"
unset GIT_INDEX_FILE
git archive --format=zip -o "releases/t20-toolkit-$v.zip" "$tree" README.md module.json fonts icons scripts styles
git add "releases/t20-toolkit-$v.zip"
echo "Pronto: releases/t20-toolkit-$v.zip"
