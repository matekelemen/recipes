import { humanizeTag } from '../catalogue.js';
import { formatQuantity } from '../units.js';
import { escapeHtml, pluralize, tagPillHtml } from './dom.js';

const MAX_PORTIONS = 100;
const MAX_NESTING = 4;

export function renderRecipeView(
  root,
  {
    recipe,
    catalogue,
    units,
    portions,
    warnings = [],
    onPortionsChange,
    onTagSearch,
  },
) {
  const baseServings = recipe.servings;
  let target = clampPortions(Number.isFinite(portions) ? portions : baseServings, baseServings);
  const expanded = new Set();
  const categoryLabels = new Map(
    (catalogue.tagGroups ?? []).map((group) => [group.key, group.label]),
  );
  const authoredTags = recipe.tagList.filter((tag) => tag.category !== 'ingredient');
  const linkedRecipes = uniqueLinks(recipe, catalogue);

  const eyebrow = authoredTags
    .filter((tag) => tag.category === 'cuisine' || tag.category === 'temperature')
    .map((tag) => tag.label)
    .join(' · ');

  const tagsHtml = authoredTags
    .map((tag) =>
      tagPillHtml(tag, {
        interactive: true,
        title: `Search recipes tagged ${categoryLabels.get(tag.category) ?? humanizeTag(tag.category)}: ${tag.label}`,
      }),
    )
    .join('');

  root.innerHTML = `
    <div class="recipe-page">
      <a class="back-link" href="#/"><span aria-hidden="true">←</span> All recipes</a>

      <header class="recipe-hero">
        ${eyebrow ? `<p class="eyebrow tag-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
        <h1>${escapeHtml(recipe.title)}</h1>
        ${recipe.description ? `<p class="lede">${escapeHtml(recipe.description)}</p>` : ''}
        <div class="recipe-meta-row">
          ${recipe.time ? `<span class="meta-chip">${escapeHtml(recipe.time)}</span>` : ''}
          <span class="meta-chip">Serves ${escapeHtml(baseServings)}</span>
          ${linkedRecipes.length > 0 ? `<span class="meta-chip">${linkedRecipes.length} linked ${pluralize(linkedRecipes.length, 'recipe')}</span>` : ''}
          ${sourceHtml(recipe.source)}
        </div>
        ${tagsHtml ? `<div class="recipe-tags">${tagsHtml}</div>` : ''}
      </header>

      ${warningHtml(warnings)}

      <section class="portion-bar" aria-label="Scale this recipe">
        <div class="portion-copy">
          <span class="field-label">Portion setter</span>
          <p class="portion-note" id="portion-note" aria-live="polite"></p>
        </div>
        <div class="portion-controls">
          <div class="portion-stepper">
            <button type="button" id="portion-minus" aria-label="Decrease portions">−</button>
            <label class="sr-only" for="portion-input">Number of portions</label>
            <input id="portion-input" type="number" min="1" max="${MAX_PORTIONS}" step="1" inputmode="decimal" value="${target}" />
            <button type="button" id="portion-plus" aria-label="Increase portions">+</button>
          </div>
          <span class="portion-unit">portions</span>
          <button type="button" class="text-button" id="portion-reset">Reset</button>
        </div>
      </section>

      <div class="recipe-layout">
        <section class="recipe-section ingredients-section" aria-labelledby="ingredients-heading">
          <div class="section-heading">
            <h2 id="ingredients-heading">Ingredients</h2>
            <span class="section-note" id="ingredient-count"></span>
          </div>
          <div id="ingredients-body"></div>
        </section>

        <section class="recipe-section method-section" aria-labelledby="method-heading">
          <div class="section-heading">
            <h2 id="method-heading">Method</h2>
            <span class="section-note">${recipe.steps.length} ${pluralize(recipe.steps.length, 'step')}</span>
          </div>
          <ol class="steps">
            ${recipe.steps.map((step) => `<li><div class="step-text">${escapeHtml(step)}</div></li>`).join('')}
          </ol>
        </section>
      </div>

      ${linkedRecipesHtml(linkedRecipes)}
    </div>
  `;

  const ingredientsBody = root.querySelector('#ingredients-body');
  const portionInput = root.querySelector('#portion-input');
  const portionNote = root.querySelector('#portion-note');
  const ingredientCount = root.querySelector('#ingredient-count');
  const minusButton = root.querySelector('#portion-minus');
  const plusButton = root.querySelector('#portion-plus');
  const resetButton = root.querySelector('#portion-reset');

  renderIngredients();
  updatePortionText();

  minusButton.addEventListener('click', () => setPortions(target - 1));
  plusButton.addEventListener('click', () => setPortions(target + 1));
  resetButton.addEventListener('click', () => setPortions(baseServings));

  portionInput.addEventListener('input', () => {
    const value = Number(portionInput.value);
    if (portionInput.value.trim() === '' || !Number.isFinite(value)) return;
    if (value < 1 || value > MAX_PORTIONS) return;
    target = value;
    onPortionsChange(target);
    updatePortionText();
    renderIngredients();
  });

  portionInput.addEventListener('change', () => {
    setPortions(Number(portionInput.value));
  });

  ingredientsBody.addEventListener('click', (event) => {
    const button = event.target.closest('[data-expand]');
    if (!button) return;
    const key = button.dataset.expand;
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    renderIngredients();
    const nextButton = [...ingredientsBody.querySelectorAll('[data-expand]')].find(
      (candidate) => candidate.dataset.expand === key,
    );
    nextButton?.focus();
  });

  root.querySelector('.recipe-tags')?.addEventListener('click', (event) => {
    const tag = event.target.closest('[data-tag-key]');
    if (tag) onTagSearch(tag.dataset.tagKey);
  });

  function setPortions(value) {
    target = clampPortions(value, baseServings);
    portionInput.value = String(target);
    onPortionsChange(target);
    updatePortionText();
    renderIngredients();
  }

  function updatePortionText() {
    const factor = target / baseServings;
    portionNote.textContent =
      Math.abs(factor - 1) < 1e-9
        ? `Base recipe: ${portionText(baseServings, units)}.`
        : `Scaled ×${formatFactor(factor)} from ${portionText(baseServings, units)}.`;
    ingredientCount.textContent = `for ${portionText(target, units)}`;
    minusButton.disabled = target <= 1;
    plusButton.disabled = target >= MAX_PORTIONS;
    resetButton.disabled = Math.abs(target - baseServings) < 1e-9;
  }

  function renderIngredients() {
    const factor = target / baseServings;
    ingredientsBody.innerHTML = `
      <ul class="ingredient-list">
        ${ingredientItems({
          recipe,
          factor,
          path: recipe.id,
          depth: 0,
          ancestry: new Set([recipe.id]),
          expanded,
          catalogue,
          units,
        })}
      </ul>`;
  }
}

function ingredientItems({ recipe, factor, path, depth, ancestry, expanded, catalogue, units }) {
  return recipe.ingredients
    .map((ingredient, index) => {
      const key = `${path}:${index}`;
      const quantity = quantityHtml(ingredient, factor, units);
      const targetRecipe = ingredient.ref ? catalogue.byId.get(ingredient.ref) : null;
      const isExpanded = expanded.has(key);
      const canExpand =
        Boolean(targetRecipe) && depth < MAX_NESTING && !ancestry.has(targetRecipe.id);

      let nameHtml = escapeHtml(ingredient.name);
      if (targetRecipe) {
        nameHtml = `<a class="ingredient-link" href="#/recipe/${encodeURIComponent(targetRecipe.id)}">${escapeHtml(ingredient.name)}</a>`;
      }

      let extra = '';
      if (ingredient.ref && !targetRecipe) {
        extra = `<p class="inline-warning">Linked recipe "${escapeHtml(ingredient.ref)}" is not available.</p>`;
      } else if (ingredient.ref && targetRecipe && ancestry.has(targetRecipe.id)) {
        extra = `<p class="inline-warning">Circular reference to "${escapeHtml(targetRecipe.title)}"; not expanded.</p>`;
      } else if (ingredient.ref && targetRecipe && depth >= MAX_NESTING) {
        extra = `<p class="inline-warning">Nested recipe limit reached. Open the linked recipe to see its ingredients.</p>`;
      }

      if (canExpand) {
        extra += `<button type="button" class="link-button" data-expand="${escapeHtml(key)}" aria-expanded="${isExpanded}">${isExpanded ? 'Hide ingredients' : 'Show ingredients'}</button>`;
        if (isExpanded) {
          const targetPortions = ingredient.amount * factor;
          const nestedFactor = targetPortions / targetRecipe.servings;
          extra += `
            <div class="nested-recipe">
              <div class="nested-head">
                <span>${escapeHtml(targetRecipe.title)} · ${portionText(targetPortions, units)}</span>
                <a class="text-link" href="#/recipe/${encodeURIComponent(targetRecipe.id)}">Open recipe <span aria-hidden="true">→</span></a>
              </div>
              <ul class="ingredient-list ingredient-list--nested">
                ${ingredientItems({
                  recipe: targetRecipe,
                  factor: nestedFactor,
                  path: key,
                  depth: depth + 1,
                  ancestry: new Set([...ancestry, targetRecipe.id]),
                  expanded,
                  catalogue,
                  units,
                })}
              </ul>
            </div>`;
        }
      }

      return `
        <li class="ingredient${ingredient.ref ? ' ingredient--linked' : ''}">
          <div class="ingredient-quantity">${quantity}</div>
          <div class="ingredient-main">
            <div class="ingredient-line">
              <span class="ingredient-name">${nameHtml}</span>
              ${ingredient.ref ? '<span class="linked-badge">linked recipe</span>' : ''}
              ${ingredient.note ? `<span class="ingredient-note">${escapeHtml(ingredient.note)}</span>` : ''}
            </div>
            ${extra}
          </div>
        </li>`;
    })
    .join('');
}

function quantityHtml(ingredient, factor, units) {
  if (ingredient.amount === null) return '<span class="to-taste">to taste</span>';
  const quantity = formatQuantity(ingredient.amount * factor, ingredient.unit, units);
  return `<span class="qty-value">${escapeHtml(quantity.value)}</span>${
    quantity.unit ? ` <span class="qty-unit">${escapeHtml(quantity.unit)}</span>` : ''
  }`;
}

function portionText(value, units) {
  const quantity = formatQuantity(value, 'portion', units);
  return `${quantity.value} ${quantity.unit}`.trim();
}

function clampPortions(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_PORTIONS, Math.max(1, value));
}

function formatFactor(value) {
  return String(Number(value.toFixed(2)));
}

function uniqueLinks(recipe, catalogue) {
  const links = new Map();
  for (const ingredient of recipe.ingredients) {
    if (!ingredient.ref) continue;
    const target = catalogue.byId.get(ingredient.ref);
    if (target && !links.has(target.id)) links.set(target.id, target);
  }
  return [...links.values()];
}

function linkedRecipesHtml(linkedRecipes) {
  if (linkedRecipes.length === 0) return '';
  return `
    <section class="linked-recipes" aria-labelledby="linked-heading">
      <div class="section-heading">
        <h2 id="linked-heading">Recipes used here</h2>
        <span class="section-note">Shared components, linked by id</span>
      </div>
      <div class="linked-grid">
        ${linkedRecipes
          .map(
            (recipe) => `
              <a class="linked-card" href="#/recipe/${encodeURIComponent(recipe.id)}">
                <span class="eyebrow">Linked recipe</span>
                <strong>${escapeHtml(recipe.title)}</strong>
                <span class="linked-meta">${[recipe.time ? escapeHtml(recipe.time) : '', `Serves ${escapeHtml(recipe.servings)}`].filter(Boolean).join(' · ')}</span>
                <span class="card-cta">Open <span aria-hidden="true">→</span></span>
              </a>`,
          )
          .join('')}
      </div>
    </section>`;
}

function sourceHtml(source) {
  if (!source) return '';
  if (/^https?:\/\//i.test(source)) {
    return `<a class="meta-chip" href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">Source <span aria-hidden="true">↗</span></a>`;
  }
  return `<span class="meta-chip">Source: ${escapeHtml(source)}</span>`;
}

function warningHtml(warnings) {
  if (warnings.length === 0) return '';
  return `
    <div class="inline-alert" role="status">
      <strong>Check this recipe</strong>
      <ul>${warnings.map((warning) => `<li>${escapeHtml(warning.message)}</li>`).join('')}</ul>
    </div>`;
}
