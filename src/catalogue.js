import { parseRecipe, RecipeParseError, slugifyTag } from './parser.js';
import { validate } from './schema-validator.js';
import { normalizeUnit } from './units.js';

/**
 * File-name suffixes and the language they hold. "name_en.recipe" (or plain
 * "name.recipe") is the original; "name_cn.recipe" is its Chinese translation.
 */
export const TRANSLATION_SUFFIXES = { cn: 'zh' };

/** { base, lang } for a translation file name, or null for an original recipe. */
export function translationFileInfo(file) {
  const match = /^(.*)_([a-z]{2})\.recipe$/.exec(file);
  if (!match || !TRANSLATION_SUFFIXES[match[2]]) return null;
  return { base: match[1], suffix: match[2], lang: TRANSLATION_SUFFIXES[match[2]] };
}

/** The shared base of "pot-roast_en.recipe" / "pot-roast.recipe": "pot-roast". */
function originalBase(file) {
  return file.replace(/(?:_en)?\.recipe$/, '');
}

/**
 * Turn parsed and validated recipe documents into the catalogue model:
 * canonical units, derived ingredient tags, tag indexes and cross-references.
 */
export function buildCatalogue(entries, { schema, translationSchema, units }) {
  const recipes = [];
  const errors = [];
  const warnings = [];
  const byId = new Map();
  const byBase = new Map();
  const translationEntries = [];

  const parse = (entry, options) => {
    if (entry.error) {
      errors.push({ file: entry.file, message: entry.error });
      return null;
    }
    let doc;
    try {
      doc = parseRecipe(entry.source, options);
    } catch (error) {
      if (error instanceof RecipeParseError) {
        errors.push({ file: entry.file, line: error.line, message: error.message });
      } else {
        errors.push({ file: entry.file, message: error.message });
      }
      return null;
    }
    const schemaErrors = validate(options.translation ? translationSchema : schema, doc);
    if (schemaErrors.length > 0) {
      for (const problem of schemaErrors) {
        errors.push({ file: entry.file, path: problem.path, message: problem.message });
      }
      return null;
    }
    return doc;
  };

  for (const entry of entries) {
    if (translationFileInfo(entry.file)) {
      translationEntries.push(entry);
      continue;
    }

    const doc = parse(entry, { translation: false });
    if (!doc) continue;

    let recipe;
    try {
      recipe = normalizeRecipe(doc, units);
    } catch (error) {
      errors.push({ file: entry.file, message: error.message });
      continue;
    }

    if (byId.has(recipe.id)) {
      errors.push({
        file: entry.file,
        message: `Duplicate recipe id "${recipe.id}" (already defined by ${byId.get(recipe.id).file}).`,
      });
      continue;
    }

    recipe.file = entry.file;
    byId.set(recipe.id, recipe);
    byBase.set(originalBase(entry.file), recipe);
    recipes.push(recipe);
  }

  for (const entry of translationEntries) {
    const { base, suffix, lang } = translationFileInfo(entry.file);
    const recipe = byBase.get(base);
    if (!recipe) {
      errors.push({
        file: entry.file,
        message: `No recipe "${base}_en.recipe" (or "${base}.recipe") was loaded for this translation.`,
      });
      continue;
    }
    if (recipe.i18n[lang]) {
      errors.push({ file: entry.file, message: `"${recipe.file}" already has a ${suffix} translation.` });
      continue;
    }
    const doc = parse(entry, { translation: true });
    if (!doc) continue;

    const translation = { ...doc };
    const warn = (message) =>
      warnings.push({ file: entry.file, recipeId: recipe.id, recipeIds: [recipe.id], message });
    // Names must line up with amounts; a mismatched list is dropped rather than shifted.
    if (translation.ingredients && translation.ingredients.length !== recipe.ingredients.length) {
      warn(
        `Has ${translation.ingredients.length} ingredients but ${recipe.file} has ${recipe.ingredients.length}; the translated ingredient names are ignored.`,
      );
      delete translation.ingredients;
    }
    if (translation.steps && translation.steps.length !== recipe.steps.length) {
      warn(`Has ${translation.steps.length} steps but ${recipe.file} has ${recipe.steps.length}.`);
    }
    recipe.i18n[lang] = translation;
  }

  for (const recipe of recipes) indexRecipe(recipe);

  for (const recipe of recipes) {
    for (const ingredient of recipe.ingredients) {
      if (ingredient.ref && !byId.has(ingredient.ref)) {
        warnings.push({
          file: recipe.file,
          recipeId: recipe.id,
          recipeIds: [recipe.id],
          message: `"${recipe.title}" links to unknown recipe "${ingredient.ref}".`,
        });
      }
    }
  }

  for (const cycle of findCycles(byId)) {
    warnings.push({
      file: byId.get(cycle[0])?.file,
      recipeId: cycle[0],
      recipeIds: cycle,
      message: `Circular recipe reference: ${[...cycle, cycle[0]].join(' → ')}.`,
    });
  }

  return {
    recipes,
    byId,
    errors,
    warnings,
    tagGroups: buildTagGroups(recipes, schema),
    units,
    schema,
  };
}

function normalizeRecipe(doc, units) {
  const tags = {};
  for (const [category, values] of Object.entries(doc.tags ?? {})) {
    tags[category] = [...new Set(values)];
  }

  const ingredients = doc.ingredients.map((ingredient) => {
    let unit;
    try {
      unit = normalizeUnit(ingredient.unit, units);
    } catch (error) {
      throw new Error(`Ingredient "${ingredient.name}": ${error.message}`);
    }

    if (ingredient.ref && (ingredient.amount === null || ingredient.amount === undefined)) {
      throw new Error(
        `Ingredient "${ingredient.name}" links to recipe "${ingredient.ref}" and needs a portion amount (e.g. "4 portion | ${ingredient.name} @${ingredient.ref}").`,
      );
    }

    if (ingredient.ref && unit !== 'portion') {
      throw new Error(
        `Ingredient "${ingredient.name}" links to recipe "${ingredient.ref}" and must be measured in "portion" (e.g. "4 portion | ${ingredient.name} @${ingredient.ref}").`,
      );
    }

    if (!slugifyTag(ingredient.name)) {
      throw new Error(
        `Ingredient "${ingredient.name}" needs at least one letter or number so it can become a searchable tag.`,
      );
    }

    return { ...ingredient, unit };
  });

  const recipe = {
    id: doc.id,
    title: doc.title,
    servings: doc.servings,
    tags,
    ingredients,
    steps: [...doc.steps],
  };
  if (doc.time !== undefined) recipe.time = doc.time;
  if (doc.description !== undefined) recipe.description = doc.description;
  if (doc.source !== undefined) recipe.source = doc.source;
  recipe.i18n = {};
  return recipe;
}

/** Derived tags and search text; runs once translations are attached. */
function indexRecipe(recipe) {
  const { tags, ingredients, i18n } = recipe;
  const ingredientTags = buildIngredientTags(ingredients, i18n);
  const tagList = [];
  for (const [category, values] of Object.entries(tags)) {
    for (const value of values) {
      tagList.push({
        category,
        value,
        label: humanizeTag(value),
        key: tagKey(category, value),
      });
    }
  }
  for (const tag of ingredientTags) {
    tagList.push({ ...tag, key: tagKey('ingredient', tag.value) });
  }

  recipe.ingredientTags = ingredientTags;
  recipe.tagList = tagList;
  recipe.tagKeys = new Set(tagList.map((tag) => tag.key));
  recipe.searchText = fold(
    [
      recipe.title,
      recipe.description ?? '',
      recipe.time ?? '',
      ...tagList.map((tag) => tag.label),
      ...recipe.ingredients.map((ingredient) => ingredient.name),
      ...recipe.steps,
      ...Object.values(i18n).flatMap((translation) => [
        translation.title ?? '',
        translation.description ?? '',
        translation.time ?? '',
        ...(translation.ingredients ?? []).map((ingredient) => ingredient.name),
        ...(translation.steps ?? []),
      ]),
      ...ingredientTags.flatMap((tag) => Object.values(tag.labels)),
    ].join(' '),
  );
}

function buildIngredientTags(ingredients, i18n = {}) {
  const seen = new Map();
  ingredients.forEach((ingredient, index) => {
    const value = ingredient.ref ?? slugifyTag(ingredient.name);
    if (!value || seen.has(value)) return;
    const labels = {};
    for (const [lang, translation] of Object.entries(i18n)) {
      const name = translation.ingredients?.[index]?.name;
      if (name) labels[lang] = name.trim().toLowerCase();
    }
    seen.set(value, {
      category: 'ingredient',
      value,
      label: ingredient.name.trim().toLowerCase(),
      labels,
    });
  });
  return [...seen.values()];
}

export function buildTagGroups(recipes, schema) {
  const groups = [];
  const categories = schema?.properties?.tags?.properties ?? {};
  for (const [key, property] of Object.entries(categories)) {
    groups.push({
      key,
      label: property.title ?? humanizeTag(key),
      automatic: false,
      values: new Map(),
    });
  }

  const ingredientGroup = {
    key: 'ingredient',
    label: 'Ingredients',
    automatic: true,
    values: new Map(),
  };
  groups.push(ingredientGroup);

  for (const recipe of recipes) {
    for (const [category, values] of Object.entries(recipe.tags)) {
      const group = groups.find((candidate) => candidate.key === category);
      if (!group) continue;
      for (const value of values) {
        addTag(group, value, humanizeTag(value), recipe.id);
      }
    }
    for (const tag of recipe.ingredientTags) {
      addTag(ingredientGroup, tag.value, tag.label, recipe.id, tag.labels);
    }
  }

  return groups
    .map((group) => ({
      key: group.key,
      label: group.label,
      automatic: group.automatic,
      values: [...group.values.values()]
        .map(({ value, label, labels, recipes: recipeIds }) => ({
          category: group.key,
          value,
          label,
          labels,
          count: recipeIds.size,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
    }))
    .filter((group) => group.values.length > 0);
}

function addTag(group, value, label, recipeId, labels = {}) {
  let tag = group.values.get(value);
  if (!tag) {
    tag = { value, label, labels: {}, recipes: new Set() };
    group.values.set(value, tag);
  }
  // The first recipe that translates an ingredient names it for everyone.
  for (const [lang, translated] of Object.entries(labels)) {
    tag.labels[lang] ??= translated;
  }
  tag.recipes.add(recipeId);
}

function findCycles(byId) {
  const state = new Map();
  const path = [];
  const cycles = new Map();

  function visit(id) {
    const status = state.get(id) ?? 0;
    if (status === 1) {
      const start = path.indexOf(id);
      const cycle = path.slice(start);
      const key = [...cycle].sort().join('|');
      if (!cycles.has(key)) cycles.set(key, cycle);
      return;
    }
    if (status === 2) return;

    state.set(id, 1);
    path.push(id);
    const recipe = byId.get(id);
    if (recipe) {
      for (const ref of directRefs(recipe)) {
        if (byId.has(ref)) visit(ref);
      }
    }
    path.pop();
    state.set(id, 2);
  }

  for (const id of byId.keys()) visit(id);
  return [...cycles.values()];
}

export function directRefs(recipe) {
  return [...new Set(recipe.ingredients.map((ingredient) => ingredient.ref).filter(Boolean))];
}

export function tagKey(category, value) {
  return `${category}:${value}`;
}

export function humanizeTag(value) {
  return String(value).replace(/-/g, ' ').trim().toLowerCase();
}

export function fold(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
