import { fold } from './catalogue.js';

export function createSearchState(overrides = {}) {
  return {
    include: new Set(overrides.include ?? []),
    exclude: new Set(overrides.exclude ?? []),
    mode: overrides.mode ?? 'any',
    sort: overrides.sort ?? 'fit',
    query: overrides.query ?? '',
    tagQuery: overrides.tagQuery ?? '',
  };
}

/**
 * Search recipes by text and tag sets.
 *
 * - include/exclude contain keys of the form "category:value".
 * - mode "any": at least one included tag must match.
 * - mode "all": every included tag must match.
 * - mode "only": every included tag must match, and the recipe may carry no
 *   other tags in those categories. Ingredient tags are exempt from the
 *   "no other tags" part: requiring a recipe to contain no ingredients other
 *   than the selected ones would make ingredient search useless.
 * - mode "covered": the recipe may carry no tags outside the included tags in
 *   each category that has a selection. Extra included tags are fine. This is
 *   the "cook with what I have" mode: select the ingredients in your fridge
 *   and only recipes whose ingredients are all covered will match.
 * - sort "fit": rank by the number of included tags that match.
 *
 * options.title(recipe) gives the title to sort by (the displayed, possibly
 * translated title) and options.compare compares two titles.
 */
export function searchRecipes(recipes, state, options = {}) {
  const titleOf = options.title ?? ((recipe) => recipe.title);
  const compare =
    options.compare ?? ((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  const include = state.include ?? new Set();
  const exclude = state.exclude ?? new Set();
  const mode = state.mode ?? 'any';
  const sort = state.sort ?? 'fit';
  const tokens = fold(state.query ?? '')
    .split(/\s+/)
    .filter(Boolean);

  const selectedByCategory = new Map();
  for (const key of include) {
    const separator = key.indexOf(':');
    if (separator === -1) continue;
    const category = key.slice(0, separator);
    if (!selectedByCategory.has(category)) selectedByCategory.set(category, new Set());
    selectedByCategory.get(category).add(key.slice(separator + 1));
  }

  const hits = [];

  for (const recipe of recipes) {
    if (tokens.some((token) => !recipe.searchText.includes(token))) continue;
    if ([...exclude].some((key) => recipe.tagKeys.has(key))) continue;

    let matched = [];
    let score = 0;

    if (include.size > 0) {
      matched = [...include].filter((key) => recipe.tagKeys.has(key));
      const hasAny = matched.length > 0;
      const hasAll = matched.length === include.size;

      if (mode === 'any' && !hasAny) continue;
      if (mode === 'all' && !hasAll) continue;

      if (mode === 'only') {
        if (!hasAll) continue;

        let subset = true;
        for (const [category, selectedValues] of selectedByCategory) {
          if (category === 'ingredient') continue;
          if (!recipeTagsCovered(recipe, category, selectedValues)) {
            subset = false;
            break;
          }
        }
        if (!subset) continue;
      }

      if (mode === 'covered') {
        let subset = true;
        for (const [category, selectedValues] of selectedByCategory) {
          if (!recipeTagsCovered(recipe, category, selectedValues)) {
            subset = false;
            break;
          }
        }
        if (!subset) continue;
      }

      score = matched.length;
    }

    hits.push({ recipe, score, matched });
  }

  hits.sort((a, b) => {
    if (sort === 'fit' && b.score !== a.score) return b.score - a.score;
    return compare(titleOf(a.recipe), titleOf(b.recipe));
  });

  return hits;
}

function recipeTagsCovered(recipe, category, selectedValues) {
  return recipe.tagList
    .filter((tag) => tag.category === category)
    .every((tag) => selectedValues.has(tag.value));
}
