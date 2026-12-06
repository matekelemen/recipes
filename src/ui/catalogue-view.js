import { fold } from '../catalogue.js';
import { searchRecipes } from '../search.js';
import { escapeHtml, pluralize, tagPillHtml } from './dom.js';

const MODE_HINTS = {
  any: 'Showing recipes that match at least one included tag.',
  all: 'Showing recipes that match every included tag.',
  covered:
    'Showing recipes whose tags in every selected category are all included. Extra selected tags are fine — this is the “cook with what I have” mode.',
  only:
    'Showing recipes that match every included tag and carry no other tags in those categories. Ingredient tags are not restricted.',
};

export function renderCatalogueView(root, { catalogue, search }) {
  const recipes = catalogue.recipes;
  const tagCount = catalogue.tagGroups.reduce((total, group) => total + group.values.length, 0);
  const categoryLabels = new Map(catalogue.tagGroups.map((group) => [group.key, group.label]));

  root.innerHTML = `
    <section class="hero">
      <p class="eyebrow">${recipes.length} ${pluralize(recipes.length, 'recipe')}</p>
    </section>

    <div class="catalogue-layout">
      <aside class="search-panel" aria-label="Search the catalogue">
        <div class="panel-heading">
          <h2>Find a recipe</h2>
          <button type="button" class="text-button" id="reset-search">Reset</button>
        </div>

        <label class="field">
          <span class="field-label">Search</span>
          <span class="search-input-wrap">
            <svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"></circle><path d="m13 13 4 4"></path></svg>
            <input id="recipe-query" type="search" placeholder="Title, ingredient, step…" autocomplete="off" value="${escapeHtml(search.query)}" />
          </span>
        </label>

        <div class="tag-heading">
          <h2>Tags</h2>
          <span class="tag-total" id="tag-total">${tagCount} available</span>
        </div>
        <label class="field field--tag-search">
          <span class="field-label">Find a tag</span>
          <span class="search-input-wrap">
            <svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"></circle><path d="m13 13 4 4"></path></svg>
            <input id="tag-query" type="search" placeholder="Filter tags…" autocomplete="off" value="${escapeHtml(search.tagQuery)}" />
          </span>
        </label>
        <div class="tag-legend" aria-hidden="true">
          <span><i class="legend-dot legend-dot--include"></i>include</span>
          <span><i class="legend-dot legend-dot--exclude"></i>exclude</span>
        </div>
        <p class="selection-summary" id="selection-summary"></p>

        <div class="tag-groups" id="tag-groups">
          ${catalogue.tagGroups.map((group) => tagGroupHtml(group, search)).join('')}
          ${catalogue.tagGroups.length === 0 ? '<p class="muted">No tags were found in the recipe files.</p>' : ''}
        </div>
        <p class="tag-empty muted" id="tag-no-results" hidden></p>
      </aside>

      <section class="results" aria-label="Recipe results">
        <div class="results-heading">
          <div>
            <p class="eyebrow">Recipes</p>
            <p class="result-count" id="result-count" aria-live="polite"></p>
          </div>
          <div class="result-controls">
            <label class="compact-field">
              <span>Match</span>
              <select id="mode-select">
                <option value="any"${search.mode === 'any' ? ' selected' : ''}>Any tag</option>
                <option value="all"${search.mode === 'all' ? ' selected' : ''}>All tags</option>
                <option value="covered"${search.mode === 'covered' ? ' selected' : ''}>Fully covered</option>
                <option value="only"${search.mode === 'only' ? ' selected' : ''}>Only these</option>
              </select>
            </label>
            <label class="compact-field">
              <span>Sort</span>
              <select id="sort-select">
                <option value="fit"${search.sort === 'fit' ? ' selected' : ''}>Best fit</option>
                <option value="title"${search.sort === 'title' ? ' selected' : ''}>A–Z</option>
              </select>
            </label>
          </div>
        </div>
        <p class="mode-hint" id="mode-hint"></p>
        <div class="results-grid" id="results-grid"></div>
      </section>
    </div>
  `;

  const queryInput = root.querySelector('#recipe-query');
  const tagQueryInput = root.querySelector('#tag-query');
  const modeSelect = root.querySelector('#mode-select');
  const sortSelect = root.querySelector('#sort-select');
  const resetButton = root.querySelector('#reset-search');
  const resultCount = root.querySelector('#result-count');
  const resultsGrid = root.querySelector('#results-grid');
  const modeHint = root.querySelector('#mode-hint');
  const selectionSummary = root.querySelector('#selection-summary');
  const tagTotal = root.querySelector('#tag-total');
  const tagNoResults = root.querySelector('#tag-no-results');
  const tagGroups = [...root.querySelectorAll('.tag-group')];
  const chips = [...root.querySelectorAll('.tag-chip')];

  for (const chip of chips) syncChip(chip, search);
  filterTags();
  updateResults();

  root.querySelector('#tag-groups').addEventListener('click', (event) => {
    const chip = event.target.closest('.tag-chip');
    if (!chip) return;
    cycleTag(chip, search);
    syncChip(chip, search);
    updateResults();
  });

  queryInput.addEventListener('input', () => {
    search.query = queryInput.value;
    updateResults();
  });

  tagQueryInput.addEventListener('input', () => {
    search.tagQuery = tagQueryInput.value;
    filterTags();
    updateResults();
  });

  modeSelect.addEventListener('change', () => {
    search.mode = modeSelect.value;
    updateResults();
  });

  sortSelect.addEventListener('change', () => {
    search.sort = sortSelect.value;
    updateResults();
  });

  resetButton.addEventListener('click', reset);

  function reset() {
    search.include.clear();
    search.exclude.clear();
    search.query = '';
    search.tagQuery = '';
    search.mode = 'any';
    search.sort = 'fit';
    queryInput.value = '';
    tagQueryInput.value = '';
    modeSelect.value = 'any';
    sortSelect.value = 'fit';
    for (const chip of chips) syncChip(chip, search);
    filterTags();
    updateResults();
  }

  function filterTags() {
    const query = fold(search.tagQuery.trim());
    let visibleTotal = 0;

    for (const group of tagGroups) {
      let visible = 0;
      for (const chip of group.querySelectorAll('.tag-chip')) {
        const key = chip.dataset.key;
        const selected = search.include.has(key) || search.exclude.has(key);
        const value = key.slice(key.indexOf(':') + 1);
        const matches = !query || fold(`${chip.dataset.label} ${value}`).includes(query);
        chip.hidden = !(selected || matches);
        if (!chip.hidden) visible += 1;
      }
      group.hidden = visible === 0;
      visibleTotal += visible;
      if (group.tagName === 'DETAILS') {
        group.open = query
          ? true
          : [...search.include, ...search.exclude].some((tagKey) =>
              tagKey.startsWith(`${group.dataset.category}:`),
            );
      }
    }

    tagTotal.textContent = query
      ? `${visibleTotal} ${pluralize(visibleTotal, 'tag')} shown`
      : `${tagCount} available`;
    tagNoResults.hidden = !query || visibleTotal > 0;
    tagNoResults.textContent =
      query && visibleTotal === 0 ? `No tags match “${search.tagQuery.trim()}”.` : '';
  }

  function updateResults() {
    const hits = searchRecipes(recipes, search);
    const hasFilters =
      search.include.size > 0 || search.exclude.size > 0 || search.query.trim() !== '';
    const hasAnyFilter = hasFilters || search.tagQuery.trim() !== '';

    if (hits.length === 0) {
      resultsGrid.innerHTML = `
        <div class="empty-state">
          <p class="eyebrow">Nothing on the shelf</p>
          <h3>No recipes match.</h3>
          <p>Try removing a tag or widening the match mode.</p>
          <button type="button" class="button" data-reset-search>Reset search</button>
        </div>`;
      resultsGrid.querySelector('[data-reset-search]').addEventListener('click', reset);
    } else {
      resultsGrid.innerHTML = hits
        .map((hit) => cardHtml(hit, search, categoryLabels))
        .join('');
    }

    const total = recipes.length;
    resultCount.textContent = hasFilters
      ? `${hits.length} of ${total} ${pluralize(total, 'recipe')}`
      : `All ${total} ${pluralize(total, 'recipe')}`;

    const included = search.include.size;
    const excluded = search.exclude.size;
    selectionSummary.textContent =
      included || excluded
        ? `${included} included · ${excluded} excluded`
        : 'No tags selected';
    resetButton.disabled = !hasAnyFilter && search.mode === 'any' && search.sort === 'fit';
    modeHint.textContent =
      included === 0
        ? 'Select tags to narrow the catalogue. Match modes apply to the included tags; “Fully covered” is useful for cooking with what you have.'
        : MODE_HINTS[search.mode] ?? MODE_HINTS.any;
  }
}

function tagGroupHtml(group, search) {
  const isOpen =
    group.automatic &&
    (search.tagQuery.trim() !== '' ||
      [...search.include, ...search.exclude].some((key) => key.startsWith(`${group.key}:`)));
  const titleTag = group.automatic ? 'span' : 'h3';
  const heading = `
    <span class="category-dot" data-category="${escapeHtml(group.key)}"></span>
    <${titleTag} class="tag-group-title">${escapeHtml(group.label)}</${titleTag}>
    ${group.automatic ? '<span class="auto-badge">auto</span>' : ''}
    <span class="tag-group-count">${group.values.length}</span>`;
  const chips = group.values
    .map((tag) => tagChipHtml(group.key, tag, search))
    .join('');

  if (group.automatic) {
    return `
      <details class="tag-group tag-group--details" data-category="${escapeHtml(group.key)}"${isOpen ? ' open' : ''}>
        <summary class="tag-group-heading">${heading}</summary>
        <div class="tag-list">${chips}</div>
      </details>`;
  }

  return `
    <section class="tag-group" data-category="${escapeHtml(group.key)}">
      <div class="tag-group-heading">${heading}</div>
      <div class="tag-list">${chips}</div>
    </section>`;
}

function tagChipHtml(category, tag, search) {
  const key = `${category}:${tag.value}`;
  const state = search.include.has(key)
    ? 'include'
    : search.exclude.has(key)
      ? 'exclude'
      : 'off';

  return `
    <button
      type="button"
      class="tag-chip"
      data-key="${escapeHtml(key)}"
      data-category="${escapeHtml(category)}"
      data-label="${escapeHtml(tag.label)}"
      data-state="${state}"
      aria-pressed="${state === 'include'}"
    >
      <span class="tag-mark" aria-hidden="true">${state === 'include' ? '+' : state === 'exclude' ? '−' : ''}</span>
      <span>${escapeHtml(tag.label)}</span>
      <span class="tag-count">${tag.count}</span>
    </button>`;
}

function syncChip(chip, search) {
  const key = chip.dataset.key;
  const state = search.include.has(key)
    ? 'include'
    : search.exclude.has(key)
      ? 'exclude'
      : 'off';
  const label = chip.dataset.label;

  chip.dataset.state = state;
  chip.setAttribute('aria-pressed', String(state === 'include'));
  chip.querySelector('.tag-mark').textContent =
    state === 'include' ? '+' : state === 'exclude' ? '−' : '';
  chip.title =
    state === 'include'
      ? `${label}: included — click to exclude`
      : state === 'exclude'
        ? `${label}: excluded — click to clear`
        : `${label}: click to include`;
  chip.setAttribute('aria-label', chip.title);
}

function cycleTag(chip, search) {
  const key = chip.dataset.key;
  if (search.include.has(key)) {
    search.include.delete(key);
    search.exclude.add(key);
  } else if (search.exclude.has(key)) {
    search.exclude.delete(key);
  } else {
    search.include.add(key);
  }
}

function cardHtml(hit, search, categoryLabels) {
  const { recipe, score } = hit;
  const authoredTags = recipe.tagList.filter((tag) => tag.category !== 'ingredient');
  const cuisine = authoredTags.find((tag) => tag.category === 'cuisine');
  const tags = authoredTags
    .map((tag) =>
      tagPillHtml(tag, {
        title: `${categoryLabels.get(tag.category) ?? tag.category}: ${tag.label}`,
      }),
    )
    .join('');
  const meta = [
    recipe.time ? escapeHtml(recipe.time) : '',
    `Serves ${escapeHtml(recipe.servings)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const matchBadge =
    search.include.size > 0
      ? `<span class="match-badge">${score}/${search.include.size} ${pluralize(search.include.size, 'tag')} matched</span>`
      : '';

  return `
    <article class="recipe-card" data-category="${cuisine ? 'cuisine' : 'method'}">
      <a class="card-link" href="#/recipe/${encodeURIComponent(recipe.id)}">
        <div class="card-top">
          <span class="card-monogram" aria-hidden="true">${escapeHtml(recipe.title.charAt(0))}</span>
          ${matchBadge}
        </div>
        <h3>${escapeHtml(recipe.title)}</h3>
        ${recipe.description ? `<p class="card-description">${escapeHtml(recipe.description)}</p>` : ''}
        <p class="card-meta">${meta}</p>
        <div class="card-tags">${tags}</div>
        <span class="card-cta">View recipe <span aria-hidden="true">→</span></span>
      </a>
    </article>`;
}
