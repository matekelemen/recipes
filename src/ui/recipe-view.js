import { humanizeTag } from '../catalogue.js';
import {
  categoryLabel,
  ingredientName,
  ingredientNote,
  isUntranslated,
  recipeSteps,
  rt,
  t,
  tagLabel,
  unitLabel,
} from '../i18n.js';
import { formatQuantity } from '../units.js';
import { escapeHtml, tagPillHtml } from './dom.js';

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
    (catalogue.tagGroups ?? []).map((group) => [group.key, categoryLabel(group.key, group.label)]),
  );
  const authoredTags = recipe.tagList
    .filter((tag) => tag.category !== 'ingredient')
    .map((tag) => ({ ...tag, label: tagLabel(tag) }));
  const linkedRecipes = uniqueLinks(recipe, catalogue);
  const title = rt(recipe, 'title');
  const description = rt(recipe, 'description');
  const time = rt(recipe, 'time');
  const steps = recipeSteps(recipe);

  const eyebrow = authoredTags
    .filter((tag) => tag.category === 'cuisine' || tag.category === 'temperature')
    .map((tag) => tag.label)
    .join(' · ');

  const tagsHtml = authoredTags
    .map((tag) =>
      tagPillHtml(tag, {
        interactive: true,
        title: t('recipe.searchTag', {
          category: categoryLabels.get(tag.category) ?? humanizeTag(tag.category),
          label: tag.label,
        }),
      }),
    )
    .join('');

  root.innerHTML = `
    <div class="recipe-page">
      <a class="back-link" href="#/"><span aria-hidden="true">←</span> ${escapeHtml(t('recipe.back'))}</a>

      <header class="recipe-hero">
        ${eyebrow ? `<p class="eyebrow tag-eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
        <h1>${escapeHtml(title)}</h1>
        ${description ? `<p class="lede">${escapeHtml(description)}</p>` : ''}
        <div class="recipe-meta-row">
          ${time ? `<span class="meta-chip">${escapeHtml(time)}</span>` : ''}
          <span class="meta-chip">${escapeHtml(t('cat.serves', { count: baseServings }))}</span>
          ${linkedRecipes.length > 0 ? `<span class="meta-chip">${escapeHtml(t('recipe.linkedCount', { count: linkedRecipes.length }))}</span>` : ''}
          ${sourceHtml(rt(recipe, 'source'))}
        </div>
        ${tagsHtml ? `<div class="recipe-tags">${tagsHtml}</div>` : ''}
      </header>

      ${isUntranslated(recipe) ? `<p class="inline-alert translation-note" role="note">${escapeHtml(t('recipe.untranslated'))}</p>` : ''}
      ${warningHtml(warnings)}

      <section class="portion-bar" aria-label="${escapeHtml(t('recipe.scale'))}">
        <div class="portion-copy">
          <span class="field-label">${escapeHtml(t('recipe.portionSetter'))}</span>
          <p class="portion-note" id="portion-note" aria-live="polite"></p>
        </div>
        <div class="portion-controls">
          <div class="portion-stepper">
            <button type="button" id="portion-minus" aria-label="${escapeHtml(t('recipe.decrease'))}">−</button>
            <label class="sr-only" for="portion-input">${escapeHtml(t('recipe.portionCount'))}</label>
            <input id="portion-input" type="number" min="1" max="${MAX_PORTIONS}" step="1" inputmode="decimal" value="${target}" />
            <button type="button" id="portion-plus" aria-label="${escapeHtml(t('recipe.increase'))}">+</button>
          </div>
          <span class="portion-unit">${escapeHtml(t('recipe.portions'))}</span>
          <button type="button" class="text-button" id="portion-reset">${escapeHtml(t('recipe.reset'))}</button>
        </div>
      </section>

      <div class="recipe-layout">
        <section class="recipe-section ingredients-section" aria-labelledby="ingredients-heading">
          <div class="section-heading">
            <h2 id="ingredients-heading">${escapeHtml(t('recipe.ingredients'))}</h2>
            <span class="section-note" id="ingredient-count"></span>
          </div>
          <div id="ingredients-body"></div>
        </section>

        <section class="recipe-section method-section" aria-labelledby="method-heading">
          <div class="section-heading">
            <h2 id="method-heading">${escapeHtml(t('recipe.method'))}</h2>
            <span class="section-note">${escapeHtml(t('recipe.steps', { count: steps.length }))}</span>
          </div>
          <ol class="steps">
            ${steps.map((step) => `<li><div class="step-text">${escapeHtml(step)}</div></li>`).join('')}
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
        ? t('recipe.base', { portions: portionText(baseServings, units) })
        : t('recipe.scaled', {
            factor: formatFactor(factor),
            portions: portionText(baseServings, units),
          });
    ingredientCount.textContent = t('recipe.for', { portions: portionText(target, units) });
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
      const name = ingredientName(recipe, index);
      const note = ingredientNote(recipe, index);
      const quantity = quantityHtml(ingredient, factor, units);
      const targetRecipe = ingredient.ref ? catalogue.byId.get(ingredient.ref) : null;
      const isExpanded = expanded.has(key);
      const canExpand =
        Boolean(targetRecipe) && depth < MAX_NESTING && !ancestry.has(targetRecipe.id);

      let nameHtml = escapeHtml(name);
      if (targetRecipe) {
        nameHtml = `<a class="ingredient-link" href="#/recipe/${encodeURIComponent(targetRecipe.id)}">${escapeHtml(name)}</a>`;
      }

      let extra = '';
      if (ingredient.ref && !targetRecipe) {
        extra = `<p class="inline-warning">${escapeHtml(t('recipe.missingLink', { id: ingredient.ref }))}</p>`;
      } else if (ingredient.ref && targetRecipe && ancestry.has(targetRecipe.id)) {
        extra = `<p class="inline-warning">${escapeHtml(t('recipe.circular', { title: rt(targetRecipe, 'title') }))}</p>`;
      } else if (ingredient.ref && targetRecipe && depth >= MAX_NESTING) {
        extra = `<p class="inline-warning">${escapeHtml(t('recipe.nestLimit'))}</p>`;
      }

      if (canExpand) {
        extra += `<button type="button" class="link-button" data-expand="${escapeHtml(key)}" aria-expanded="${isExpanded}">${escapeHtml(t(isExpanded ? 'recipe.hideIngredients' : 'recipe.showIngredients'))}</button>`;
        if (isExpanded) {
          const targetPortions = ingredient.amount * factor;
          const nestedFactor = targetPortions / targetRecipe.servings;
          extra += `
            <div class="nested-recipe">
              <div class="nested-head">
                <span>${escapeHtml(rt(targetRecipe, 'title'))} · ${escapeHtml(portionText(targetPortions, units))}</span>
                <a class="text-link" href="#/recipe/${encodeURIComponent(targetRecipe.id)}">${escapeHtml(t('recipe.open'))} <span aria-hidden="true">→</span></a>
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
              ${ingredient.ref ? `<span class="linked-badge">${escapeHtml(t('recipe.linkedBadge'))}</span>` : ''}
              ${note ? `<span class="ingredient-note">${escapeHtml(note)}</span>` : ''}
            </div>
            ${extra}
          </div>
        </li>`;
    })
    .join('');
}

function quantityHtml(ingredient, factor, units) {
  if (ingredient.amount === null) return `<span class="to-taste">${escapeHtml(t('recipe.toTaste'))}</span>`;
  const quantity = formatQuantity(ingredient.amount * factor, ingredient.unit, units);
  return `<span class="qty-value">${escapeHtml(quantity.value)}</span>${
    quantity.unit ? ` <span class="qty-unit">${escapeHtml(unitLabel(quantity.unit))}</span>` : ''
  }`;
}

function portionText(value, units) {
  const quantity = formatQuantity(value, 'portion', units);
  return `${quantity.value} ${unitLabel(quantity.unit)}`.trim();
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
        <h2 id="linked-heading">${escapeHtml(t('recipe.usedHere'))}</h2>
        <span class="section-note">${escapeHtml(t('recipe.usedHereNote'))}</span>
      </div>
      <div class="linked-grid">
        ${linkedRecipes
          .map(
            (recipe) => `
              <a class="linked-card" href="#/recipe/${encodeURIComponent(recipe.id)}">
                <span class="eyebrow">${escapeHtml(t('recipe.linkedRecipe'))}</span>
                <strong>${escapeHtml(rt(recipe, 'title'))}</strong>
                <span class="linked-meta">${[rt(recipe, 'time') ? escapeHtml(rt(recipe, 'time')) : '', escapeHtml(t('cat.serves', { count: recipe.servings }))].filter(Boolean).join(' · ')}</span>
                <span class="card-cta">${escapeHtml(t('recipe.openShort'))} <span aria-hidden="true">→</span></span>
              </a>`,
          )
          .join('')}
      </div>
    </section>`;
}

function sourceHtml(source) {
  if (!source) return '';
  if (/^https?:\/\//i.test(source)) {
    return `<a class="meta-chip" href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('recipe.source'))} <span aria-hidden="true">↗</span></a>`;
  }
  return `<span class="meta-chip">${escapeHtml(t('recipe.sourceNamed', { source }))}</span>`;
}

function warningHtml(warnings) {
  if (warnings.length === 0) return '';
  return `
    <div class="inline-alert" role="status">
      <strong>${escapeHtml(t('recipe.check'))}</strong>
      <ul>${warnings.map((warning) => `<li>${escapeHtml(warning.message)}</li>`).join('')}</ul>
    </div>`;
}
