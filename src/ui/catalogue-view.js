import { fold } from '../catalogue.js';
import { categoryLabel, collator, rt, t, tagLabel } from '../i18n.js';
import { searchRecipes } from '../search.js';
import { escapeHtml, tagPillHtml } from './dom.js';

const MODES = ['any', 'all', 'covered', 'only'];

export function renderCatalogueView(root, { catalogue, search }) {
  const recipes = catalogue.recipes;
  const tagCount = catalogue.tagGroups.reduce((total, group) => total + group.values.length, 0);
  const compare = collator().compare;
  const tagGroupsView = catalogue.tagGroups.map((group) => ({
    ...group,
    label: categoryLabel(group.key, group.label),
    values: group.values
      .map((tag) => ({ ...tag, label: tagLabel(tag) }))
      .sort((a, b) => compare(a.label, b.label)),
  }));
  const categoryLabels = new Map(tagGroupsView.map((group) => [group.key, group.label]));

  root.innerHTML = `
    <section class="hero">
      <p class="eyebrow">${escapeHtml(t('cat.recipeCount', { count: recipes.length }))}</p>
    </section>

    <div class="catalogue-layout">
      <aside class="search-panel" aria-label="${escapeHtml(t('cat.searchPanel'))}">
        <div class="panel-heading">
          <h2>${escapeHtml(t('cat.find'))}</h2>
          <button type="button" class="text-button" id="reset-search">${escapeHtml(t('cat.reset'))}</button>
        </div>

        <label class="field">
          <span class="field-label">${escapeHtml(t('cat.search'))}</span>
          <span class="search-input-wrap">
            <svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"></circle><path d="m13 13 4 4"></path></svg>
            <input id="recipe-query" type="search" placeholder="${escapeHtml(t('cat.searchPlaceholder'))}" autocomplete="off" value="${escapeHtml(search.query)}" />
          </span>
        </label>

        <div class="tag-heading">
          <h2>${escapeHtml(t('cat.tags'))}</h2>
          <span class="tag-total" id="tag-total">${escapeHtml(t('cat.tagsAvailable', { count: tagCount }))}</span>
        </div>
        <label class="field field--tag-search">
          <span class="field-label">${escapeHtml(t('cat.findTag'))}</span>
          <span class="search-input-wrap">
            <svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"></circle><path d="m13 13 4 4"></path></svg>
            <input id="tag-query" type="search" placeholder="${escapeHtml(t('cat.filterTags'))}" autocomplete="off" value="${escapeHtml(search.tagQuery)}" />
          </span>
        </label>
        <div class="tag-legend" aria-hidden="true">
          <span><i class="legend-dot legend-dot--include"></i>${escapeHtml(t('cat.include'))}</span>
          <span><i class="legend-dot legend-dot--exclude"></i>${escapeHtml(t('cat.exclude'))}</span>
        </div>
        <p class="selection-summary" id="selection-summary"></p>

        <div class="tag-groups" id="tag-groups">
          ${tagGroupsView.map((group) => tagGroupHtml(group, search)).join('')}
          ${tagGroupsView.length === 0 ? `<p class="muted">${escapeHtml(t('cat.noTags'))}</p>` : ''}
        </div>
        <p class="tag-empty muted" id="tag-no-results" hidden></p>
      </aside>

      <section class="results" aria-label="${escapeHtml(t('cat.results'))}">
        <div class="results-heading">
          <div>
            <p class="eyebrow">${escapeHtml(t('cat.recipes'))}</p>
            <p class="result-count" id="result-count" aria-live="polite"></p>
          </div>
          <div class="result-controls">
            <label class="compact-field">
              <span>${escapeHtml(t('cat.match'))}</span>
              <select id="mode-select">
                ${MODES.map(
                  (mode) =>
                    `<option value="${mode}"${search.mode === mode ? ' selected' : ''}>${escapeHtml(t(`cat.mode.${mode}`))}</option>`,
                ).join('')}
              </select>
            </label>
            <label class="compact-field">
              <span>${escapeHtml(t('cat.sort'))}</span>
              <select id="sort-select">
                <option value="fit"${search.sort === 'fit' ? ' selected' : ''}>${escapeHtml(t('cat.sort.fit'))}</option>
                <option value="title"${search.sort === 'title' ? ' selected' : ''}>${escapeHtml(t('cat.sort.title'))}</option>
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
      ? t('cat.tagsShown', { count: visibleTotal })
      : t('cat.tagsAvailable', { count: tagCount });
    tagNoResults.hidden = !query || visibleTotal > 0;
    tagNoResults.textContent =
      query && visibleTotal === 0 ? t('cat.noTagMatch', { query: search.tagQuery.trim() }) : '';
  }

  function updateResults() {
    const hits = searchRecipes(recipes, search, {
      title: (recipe) => rt(recipe, 'title'),
      compare,
    });
    const hasFilters =
      search.include.size > 0 || search.exclude.size > 0 || search.query.trim() !== '';
    const hasAnyFilter = hasFilters || search.tagQuery.trim() !== '';

    if (hits.length === 0) {
      resultsGrid.innerHTML = `
        <div class="empty-state">
          <p class="eyebrow">${escapeHtml(t('cat.empty.eyebrow'))}</p>
          <h3>${escapeHtml(t('cat.empty.title'))}</h3>
          <p>${escapeHtml(t('cat.empty.body'))}</p>
          <button type="button" class="button" data-reset-search>${escapeHtml(t('cat.empty.reset'))}</button>
        </div>`;
      resultsGrid.querySelector('[data-reset-search]').addEventListener('click', reset);
    } else {
      resultsGrid.innerHTML = hits
        .map((hit) => cardHtml(hit, search, categoryLabels))
        .join('');
    }

    const total = recipes.length;
    resultCount.textContent = hasFilters
      ? t('cat.someOf', { shown: hits.length, total })
      : t('cat.all', { total });

    const included = search.include.size;
    const excluded = search.exclude.size;
    selectionSummary.textContent =
      included || excluded
        ? t('cat.selection', { included, excluded })
        : t('cat.noSelection');
    resetButton.disabled = !hasAnyFilter && search.mode === 'any' && search.sort === 'fit';
    modeHint.textContent =
      included === 0
        ? t('cat.hint.none')
        : t(`cat.hint.${MODES.includes(search.mode) ? search.mode : 'any'}`);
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
    ${group.automatic ? `<span class="auto-badge">${escapeHtml(t('cat.auto'))}</span>` : ''}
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
  chip.title = t(
    state === 'include' ? 'chip.included' : state === 'exclude' ? 'chip.excluded' : 'chip.off',
    { label },
  );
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
  const title = rt(recipe, 'title');
  const description = rt(recipe, 'description');
  const time = rt(recipe, 'time');
  const tags = authoredTags
    .map((tag) => {
      const label = tagLabel(tag);
      return tagPillHtml(
        { ...tag, label },
        { title: `${categoryLabels.get(tag.category) ?? tag.category}: ${label}` },
      );
    })
    .join('');
  const meta = [
    time ? escapeHtml(time) : '',
    escapeHtml(t('cat.serves', { count: recipe.servings })),
  ]
    .filter(Boolean)
    .join(' · ');
  const matchBadge =
    search.include.size > 0
      ? `<span class="match-badge">${escapeHtml(t('cat.matched', { score, total: search.include.size }))}</span>`
      : '';

  return `
    <article class="recipe-card" data-category="${cuisine ? 'cuisine' : 'method'}">
      <a class="card-link" href="#/recipe/${encodeURIComponent(recipe.id)}">
        <div class="card-top">
          <span class="card-monogram" aria-hidden="true">${escapeHtml([...title][0] ?? '')}</span>
          ${matchBadge}
        </div>
        <h3>${escapeHtml(title)}</h3>
        ${description ? `<p class="card-description">${escapeHtml(description)}</p>` : ''}
        <p class="card-meta">${meta}</p>
        <div class="card-tags">${tags}</div>
        <span class="card-cta">${escapeHtml(t('cat.view'))} <span aria-hidden="true">→</span></span>
      </a>
    </article>`;
}
