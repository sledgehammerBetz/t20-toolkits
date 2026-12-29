/**
 * Aprimoramentos e texto das magias: transforma os efeitos "no uso" e as descrições em HTML nos dados que o
 * catálogo de magias (spell-catalog.js) usa para mostrar e filtrar. Funções puras; sem `document` (Node), o
 * HTML vira texto por expressão regular.
 */

function clean(value) {
  return String(value ?? "").trim();
}

function norm(value) {
  return clean(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

// Um <template> só, reaproveitado: o catálogo converte milhares de trechos ao carregar.
let template = null;

export function htmlToPlainText(value) {
  // Objetos (ex.: uma descrição no formato { value }) não são texto: sem isso viravam "[object Object]".
  if (value !== null && typeof value === "object") return "";
  // O fim de um parágrafo ou item separa palavras: sem o espaço, "fim.</p><p>Início" virava "fim.Início".
  const html = clean(value).replace(/<\/(?:p|li|div|h\d|t[dhr])>|<br\s*\/?>/gi, "$& ");
  if (!html) return "";

  let text;

  if (!html.includes("<") && !html.includes("&")) text = html;
  else {
    try {
      template ??= document.createElement("template");
      template.innerHTML = html;
      text = clean(template.content.textContent);
    }
    catch (_error) {
      text = html.replace(/<[^>]+>/g, " ");
    }
  }

  // Foundry stores content links in source descriptions as inline tokens such
  // as @UUID[...]{Abalado}. When rich-text enrichment is unavailable (for
  // example in a plain-text enhancement/search path), keep the human label
  // instead of leaking the raw UUID token to the player.
  text = text
    // Alguns textos têm o link colado na palavra seguinte ("{Abalado}por"): separa, menos no plural ("{Goblin}s").
    .replace(/@UUID\[[^\]]+\]\{([^}]+)\}(?=\p{L})(?!s\b)/gu, "$1 ")
    .replace(/@UUID\[[^\]]+\](?:\{([^}]+)\})?/g, (match, label) => label || match)
    .replace(/@(Actor|Item|JournalEntry|Scene|RollTable|Macro|Playlist|Cards|Compendium)\[[^\]]+\](?:\{([^}]+)\})?/g, (match, _type, label) => label || match);

  return clean(text).replace(/\s+/g, " ");
}


export function extractEnhancements(effects) {
  const list = Array.isArray(effects)
    ? effects
    : (Array.isArray(effects?.contents) ? effects.contents : []);

  return list
    .map(effect => {
      const flags = effect?.flags?.tormenta20 ?? {};
      const label = clean(effect?.label ?? effect?.name);

      const hasCostFlag =
        flags.custo !== undefined
        && flags.custo !== null
        && clean(flags.custo) !== "";

      const onUse =
        flags.onuse === true
        || flags.onuse === 1
        || ["sim", "true", "yes", "1"].includes(norm(flags.onuse));

      // Alguns compêndios/suplementos não mantêm flags.custo/onuse no
      // ActiveEffect, mas preservam o custo diretamente no nome.
      const labelCostMatch = label.match(/^\s*\+?\s*(\d+)\s*PM\b\s*:?\s*/i);
      const isTrick = /^\s*truque\b\s*:?\s*/i.test(label);
      const looksLikeEnhancement = !!labelCostMatch || isTrick;

      if (!onUse && !hasCostFlag && !looksLikeEnhancement) return null;

      const changes = (Array.isArray(effect?.changes) ? effect.changes : [])
        .map(change => ({
          key: clean(change?.key),
          mode: change?.mode,
          value: clean(change?.value)
        }))
        .filter(change => change.key || change.value);

      const descriptionText = [
        effect?.description,
        effect?.system?.description?.value,
        effect?.system?.description,
        flags.descricao,
        flags.description
      ]
        .map(value => htmlToPlainText(value))
        .filter(Boolean)
        .join(" ");

      const changeText = changes
        .map(change => htmlToPlainText(change.value))
        .filter(Boolean)
        .join(" ");

      let text = label;

      // Se o nome for apenas o custo (por exemplo "+2 PM"), usa a
      // descrição/alteração como texto apresentado ao jogador.
      if (
        /^\s*\+?\s*\d+\s*PM\s*:?\s*$/i.test(label)
        || /^\s*truque\s*:?\s*$/i.test(label)
      ) {
        text = clean(descriptionText || changeText || label);
      }

      if (!text) text = clean(descriptionText || changeText);
      if (!text) return null;

      let cost = null;
      const flaggedCost = Number(flags.custo);

      if (Number.isFinite(flaggedCost)) cost = flaggedCost;
      else if (labelCostMatch) cost = Number(labelCostMatch[1]);
      else if (isTrick) cost = 0;

      const detailText = clean(
        [label, descriptionText, changeText]
          .filter(Boolean)
          .join(" ")
      );

      return {
        text,
        cost,
        increases:
          flags.aumenta === true
          || flags.aumenta === 1
          || ["sim", "true", "yes", "1"].includes(norm(flags.aumenta)),
        changes,
        searchText: detailText
      };
    })
    .filter(Boolean)
    .sort((a, b) =>
      (a.cost ?? Number.MAX_SAFE_INTEGER) - (b.cost ?? Number.MAX_SAFE_INTEGER)
      || a.text.localeCompare(b.text, "pt-BR")
    );
}
