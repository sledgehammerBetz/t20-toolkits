#!/bin/sh
# Prepara um lançamento: troca a versão no module.json e em scripts/constants.js e gera o zip que o Foundry baixa.
# Uso (Git Bash, na raiz do repositório):  sh releases/pacote.sh 0.15.0-beta.1
# Depois: commit, MR e merge na main. O botão de atualizar do Foundry lê o module.json da main
# e baixa o zip apontado em "download"; sem versão nova na main ninguém recebe atualização.
set -e
v="$1"
[ -n "$v" ] || { echo "Uso: sh releases/pacote.sh <versão>"; exit 1; }
cd "$(git rev-parse --show-toplevel)"
sed -i -E "s|(\"version\": \")[^\"]+|\1$v|; s|(releases/t20-toolkit-)[^\"]+(\.zip)|\1$v\2|" module.json
# A versão que o módulo mostra (Início, relato de problema, game.t20Toolkit.version) vem desta constante.
sed -i -E "s|(MODULE_VERSION = \")[^\"]+|\1$v|" scripts/constants.js
git add module.json scripts/constants.js
# O zip sai do índice do git: só entra o que está versionado (sem tests, docs e releases).
git archive --format=zip -o "releases/t20-toolkit-$v.zip" "$(git write-tree)" README.md module.json fonts icons scripts styles
git add "releases/t20-toolkit-$v.zip"
echo "Pronto: releases/t20-toolkit-$v.zip"
