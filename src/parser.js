/**
 * Parser for the small, line-oriented .recipe format.
 *
 * The parser deliberately accepts a subset of YAML-like syntax and produces
 * plain JSON that can be validated against schema/recipe.schema.json:
 *
 *   id: lasagne
 *   title: Lasagne alla bolognese
 *   servings: 6
 *   tags:
 *     cuisine: italian
 *     method: oven-bake
 *
 *   ingredients:
 *   - 4 portion | ragu @ragu
 *   - 12 | lasagne sheets
 *   - q.s. | salt
 *
 *   steps:
 *   - Heat the oven.
 *   - A continuation line must be indented.
 *
 * A translation file (e.g. lasagne_cn.recipe next to lasagne_en.recipe) uses
 * the same syntax with { translation: true }: only title, description, time
 * and source, plus ingredients as "name" or "name | note" lines (one per
 * ingredient of the original, same order) and steps. Amounts, servings and
 * tags always come from the original file.
 *
 * Keeping the grammar this small means errors can point at an exact line and
 * the format stays pleasant to write by hand.
 */

/** Header keys a translation file may contain. */
export const TRANSLATABLE_KEYS = ['title', 'description', 'time', 'source'];

export class RecipeParseError extends Error {
  constructor(message, line = null) {
    super(message);
    this.name = 'RecipeParseError';
    this.line = line;
  }
}

export function parseRecipe(source, { translation = false } = {}) {
  if (typeof source !== 'string') {
    throw new TypeError('Recipe source must be a string.');
  }

  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const doc = {};
  const seen = new Set();
  let section = 'header';
  let lastStep = -1;

  const fail = (message, index) => {
    throw new RecipeParseError(message, index + 1);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index];
    const line = raw.trimEnd();

    if (line.trim() === '' || /^\s*#/.test(line)) continue;

    // Section headers are unindented and may follow any previous section.
    const sectionMatch = /^(tags|ingredients|steps):\s*(.*)$/.exec(line);
    if (sectionMatch) {
      const key = sectionMatch[1];
      const value = sectionMatch[2].trim();
      if (translation && key === 'tags') {
        fail('A translation file has no "tags:"; tags come from the original recipe (translate tag names in data/i18n.json).', index);
      }
      if (seen.has(key)) fail(`Section "${key}" appears more than once.`, index);
      seen.add(key);
      if (value !== '') {
        fail(`"${key}:" must be followed by a list, not "${value}".`, index);
      }
      section = key;
      if (key === 'tags') doc.tags = {};
      if (key === 'ingredients') doc.ingredients = [];
      if (key === 'steps') doc.steps = [];
      continue;
    }

    if (section === 'header') {
      const match = /^([A-Za-z][A-Za-z0-9_-]*):(?:\s*(.*))?$/.exec(line);
      if (!match) {
        fail(`Expected "key: value", got "${line.trim()}".`, index);
      }

      const key = match[1].toLowerCase();
      const value = (match[2] ?? '').trim();

      if (seen.has(key)) fail(`Property "${key}" is defined more than once.`, index);
      seen.add(key);
      if (value === '') fail(`Property "${key}" needs a value.`, index);
      if (translation && !TRANSLATABLE_KEYS.includes(key)) {
        fail(
          `A translation file cannot set "${key}"; it comes from the original recipe. Allowed: ${TRANSLATABLE_KEYS.join(', ')}.`,
          index,
        );
      }

      if (key === 'servings') {
        if (!/^\d+(?:[.,]\d+)?$/.test(value)) {
          fail(`"servings" must be a number, got "${value}".`, index);
        }
        doc.servings = Number(value.replace(',', '.'));
      } else {
        doc[key] = value;
      }
      continue;
    }

    if (section === 'tags') {
      const match = /^\s*([A-Za-z][A-Za-z0-9_-]*):\s*(.+)$/.exec(line);
      if (!match) {
        fail('Expected a tag category such as "cuisine: italian".', index);
      }
      const category = match[1].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(doc.tags, category)) {
        fail(`Tag category "${category}" is defined more than once.`, index);
      }

      const values = match[2]
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      if (values.length === 0) {
        fail(`Tag category "${category}" needs at least one value.`, index);
      }

      const normalized = [];
      for (const value of values) {
        const slug = slugifyTag(value);
        if (!slug) fail(`"${value}" is not a valid tag.`, index);
        if (!normalized.includes(slug)) normalized.push(slug);
      }
      doc.tags[category] = normalized;
      continue;
    }

    if (section === 'ingredients') {
      const match = /^\s*-\s+(.+)$/.exec(line);
      if (!match) {
        fail('Expected an ingredient line starting with "-".', index);
      }
      doc.ingredients.push(
        translation
          ? parseTranslatedIngredient(match[1], index, fail)
          : parseIngredient(match[1], index, fail),
      );
      continue;
    }

    if (section === 'steps') {
      const match = /^\s*-\s+(.+)$/.exec(line);
      if (match) {
        const text = match[1].trim();
        if (text === '') fail('A step cannot be empty.', index);
        doc.steps.push(text);
        lastStep = doc.steps.length - 1;
        continue;
      }

      if (/^\s+/.test(raw) && lastStep >= 0) {
        doc.steps[lastStep] += `\n${line.trim()}`;
        continue;
      }

      fail('Expected a step starting with "-" (continuation lines must be indented).', index);
    }
  }

  return doc;
}

function parseIngredient(raw, index, fail) {
  const parts = raw.split('|').map((part) => part.trim());
  if (parts.length < 2) {
    fail('An ingredient needs "amount unit | name" (separate the name with "|").', index);
  }
  if (parts.length > 3) {
    fail('An ingredient has too many "|" separators (maximum: amount | name | note).', index);
  }

  const [amountSpec, rawName, note] = parts;
  if (rawName === '') fail('An ingredient name cannot be empty.', index);
  if (parts.length === 3 && note === '') {
    fail('An ingredient note cannot be empty after "|".', index);
  }

  let amount = null;
  let unit = null;
  if (/^(q\.?s\.?|to taste|as needed)$/i.test(amountSpec)) {
    amount = null;
  } else {
    const match = /^(\d+(?:[.,]\d+)?|\d+\s+\d+\/\d+|\d+\/\d+)(?:\s+([A-Za-z][A-Za-z0-9.]*))?$/.exec(
      amountSpec,
    );
    if (!match) {
      fail(
        `Cannot read amount "${amountSpec}". Use e.g. "500 g", "1/2", "1 1/2", or "q.s.".`,
        index,
      );
    }

    amount = parseAmount(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) {
      fail(`Amount "${match[1]}" must be greater than zero.`, index);
    }
    unit = match[2] ? match[2].toLowerCase() : null;
  }

  let name = rawName.trim();
  let ref = null;
  const refMatch = /(?:^|\s)@([a-z0-9]+(?:-[a-z0-9]+)*)\s*$/i.exec(name);
  if (refMatch) {
    ref = refMatch[1].toLowerCase();
    name = name.slice(0, refMatch.index).trim();
  }

  if (name === '') fail('An ingredient name cannot be empty.', index);
  if (ref && amount === null) {
    fail('A linked recipe needs a portion amount, e.g. "4 portion | ragu @ragu".', index);
  }

  const ingredient = { amount, unit, name };
  if (parts.length === 3) ingredient.note = note;
  if (ref) ingredient.ref = ref;
  return ingredient;
}

/** A translated ingredient line: "name" or "name | note". Amounts stay in the original. */
function parseTranslatedIngredient(raw, index, fail) {
  const parts = raw.split('|').map((part) => part.trim());
  if (parts.length > 2) {
    fail(
      'A translated ingredient is "name" or "name | note"; amounts come from the original recipe.',
      index,
    );
  }
  const [name, note] = parts;
  if (name === '') fail('A translated ingredient name cannot be empty.', index);
  const looksLikeAmount =
    /^(?:\d+(?:[.,]\d+)?|\d+\s+\d+\/\d+|\d+\/\d+)(?:\s+[A-Za-z][A-Za-z0-9.]*)?$/.test(name) ||
    /^(q\.?s\.?|to taste|as needed)$/i.test(name);
  if (parts.length === 2 && looksLikeAmount) {
    fail(
      `"${name}" looks like an amount. Write only "name" or "name | note"; amounts come from the original recipe.`,
      index,
    );
  }
  if (parts.length === 2 && note === '') {
    fail('A translated ingredient note cannot be empty after "|".', index);
  }
  const ingredient = { name };
  if (parts.length === 2) ingredient.note = note;
  return ingredient;
}

function parseAmount(value) {
  if (value.includes('/')) {
    const parts = value.trim().split(/\s+/);
    let whole = 0;
    let fraction = parts[0];
    if (parts.length === 2) {
      whole = Number(parts[0]);
      fraction = parts[1];
    }
    const [numerator, denominator] = fraction.split('/').map(Number);
    if (!Number.isFinite(whole) || !Number.isFinite(numerator) || !denominator) return NaN;
    return whole + numerator / denominator;
  }
  return Number(value.replace(',', '.'));
}

/** Make a stable, URL- and schema-friendly tag out of human-written text. */
export function slugifyTag(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
