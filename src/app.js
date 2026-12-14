import { buildCatalogue, fold } from './catalogue.js';
import {
  getLang,
  LANGUAGES,
  onLangChange,
  rt,
  setDictionary,
  setLang,
  t,
} from './i18n.js';
import { validate } from './schema-validator.js';
import { createSearchState } from './search.js';
import { renderCatalogueView } from './ui/catalogue-view.js';
import { renderRecipeView } from './ui/recipe-view.js';
import { escapeHtml } from './ui/dom.js';

const app = document.querySelector('#app');
const diagnostics = document.querySelector('#diagnostics');

const state = {
  catalogue: null,
  search: createSearchState(),
  portions: new Map(),
};

let lastFatal = null;

setupLanguageSwitch();
start();

function setupLanguageSwitch() {
  const container = document.querySelector('#lang-switch');
  container.innerHTML = LANGUAGES.map(
    (language) =>
      `<button type="button" data-lang="${language.code}" lang="${language.htmlLang}" title="${escapeHtml(language.name)}">${escapeHtml(language.label)}</button>`,
  ).join('');
  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-lang]');
    if (button) setLang(button.dataset.lang);
  });

  applyStaticText();
  onLangChange(() => {
    applyStaticText();
    if (lastFatal) {
      renderFatal(...lastFatal);
      return;
    }
    if (!state.catalogue) return;
    renderDiagnostics(state.catalogue);
    const scroll = window.scrollY;
    route();
    window.scrollTo(0, scroll);
  });
}

/** Text that lives in index.html: elements marked with data-i18n(-attr). */
function applyStaticText() {
  const lang = getLang();
  document.documentElement.lang =
    LANGUAGES.find((language) => language.code === lang)?.htmlLang ?? lang;
  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of element.dataset.i18nAttr.split(';')) {
      const [attribute, key] = pair.split(':').map((part) => part.trim());
      if (attribute && key) element.setAttribute(attribute, t(key));
    }
  }
  for (const button of document.querySelectorAll('#lang-switch [data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
}

async function start() {
  if (location.protocol === 'file:') {
    renderFatal('fatal.file', 'fatal.fileHint');
    return;
  }

  app.innerHTML = `
    <div class="loading-state">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>${escapeHtml(t('loading'))}</p>
    </div>`;

  try {
    const [recipeSchema, translationSchema, manifestSchema, units, manifest, dictionary] = await Promise.all([
      fetchJson('schema/recipe.schema.json'),
      fetchJson('schema/translation.schema.json'),
      fetchJson('schema/manifest.schema.json'),
      fetchJson('data/units.json'),
      fetchJson('recipes/manifest.json'),
      fetchJson('data/i18n.json'),
    ]);
    setDictionary(dictionary);

    const manifestErrors = validate(manifestSchema, manifest);
    if (manifestErrors.length > 0) {
      throw new Error(
        `recipes/manifest.json: ${manifestErrors.map((error) => `${error.path}: ${error.message}`).join('; ')}`,
      );
    }

    const entries = await loadRecipeFiles(manifest.recipes);
    const catalogue = buildCatalogue(entries, { schema: recipeSchema, translationSchema, units });
    addTranslatedTagsToSearch(catalogue, dictionary);
    state.catalogue = catalogue;

    renderDiagnostics(catalogue);
    route();
    window.addEventListener('hashchange', () => {
      route();
      window.scrollTo(0, 0);
    });
  } catch (error) {
    renderFatal(null, null, error.message);
  }
}

/** Let a search for "空气炸" find recipes tagged method: air-fry, in any language. */
function addTranslatedTagsToSearch(catalogue, dictionary) {
  for (const recipe of catalogue.recipes) {
    const extra = [];
    for (const translations of Object.values(dictionary ?? {})) {
      for (const tag of recipe.tagList) {
        const label = translations.tags?.[tag.category]?.[tag.value];
        if (label) extra.push(label);
      }
    }
    if (extra.length > 0) recipe.searchText += ` ${fold(extra.join(' '))}`;
  }
}

async function loadRecipeFiles(files) {
  return Promise.all(
    files.map(async (file) => {
      try {
        return {
          file,
          source: await fetchText(`recipes/${file}`),
        };
      } catch (error) {
        return { file, error: error.message };
      }
    }),
  );
}

async function fetchText(path) {
  const response = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${response.statusText}`);
  return response.text();
}

async function fetchJson(path) {
  const text = await fetchText(path);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path}: invalid JSON (${error.message})`);
  }
}

function route() {
  if (!state.catalogue) return;

  const hash = location.hash.replace(/^#/, '') || '/';
  const match = /^\/recipe\/([^/]+)$/.exec(hash);

  if (match) {
    let id;
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      renderNotFound(match[1]);
      focusMain();
      return;
    }
    const recipe = state.catalogue.byId.get(id);
    if (!recipe) {
      renderNotFound(id);
      focusMain();
      return;
    }

    document.title = `${rt(recipe, 'title')} · ${t('site.brand')}`;
    renderRecipeView(app, {
      recipe,
      catalogue: state.catalogue,
      units: state.catalogue.units,
      portions: state.portions.get(recipe.id) ?? recipe.servings,
      warnings: state.catalogue.warnings.filter((warning) =>
        (warning.recipeIds ?? [warning.recipeId]).includes(recipe.id),
      ),
      onPortionsChange: (value) => state.portions.set(recipe.id, value),
      onTagSearch: searchForTag,
    });
    focusMain();
    return;
  }

  document.title = t('site.title');
  renderCatalogueView(app, {
    catalogue: state.catalogue,
    search: state.search,
  });
  focusMain();
}

function focusMain() {
  app.focus({ preventScroll: true });
}

function searchForTag(key) {
  state.search = createSearchState({ include: [key] });
  if (location.hash === '#/' || location.hash === '') {
    route();
    window.scrollTo(0, 0);
  } else {
    location.hash = '#/';
  }
}

function renderDiagnostics(catalogue) {
  const { errors, warnings } = catalogue;
  if (errors.length === 0 && warnings.length === 0) {
    diagnostics.innerHTML = '';
    return;
  }

  const summaryParts = [];
  if (errors.length > 0) {
    const failedFiles = new Set(errors.map((error) => error.file)).size;
    summaryParts.push(t('diag.failed', { count: failedFiles }));
  }
  if (warnings.length > 0) {
    summaryParts.push(t('diag.warnings', { count: warnings.length }));
  }

  diagnostics.innerHTML = `
    <details class="diagnostics-panel"${errors.length > 0 ? ' open' : ''}>
      <summary>
        <span class="diagnostics-icon" aria-hidden="true">!</span>
        ${escapeHtml(summaryParts.join(' · '))}
      </summary>
      <div class="diagnostic-list">
        ${errors.map((error) => diagnosticItem(error, 'error')).join('')}
        ${warnings.map((warning) => diagnosticItem(warning, 'warning')).join('')}
      </div>
      <p class="diagnostics-footnote">${escapeHtml(t('diag.footnote'))}</p>
    </details>`;
}

function diagnosticItem(problem, level) {
  const locationParts = [
    problem.file,
    problem.line ? t('diag.line', { line: problem.line }) : '',
    problem.path ? problem.path : '',
  ].filter(Boolean);

  return `
    <div class="diagnostic diagnostic--${level}">
      <span class="diagnostic-level">${escapeHtml(t(level === 'error' ? 'diag.error' : 'diag.warning'))}</span>
      <div>
        <span class="diagnostic-location">${escapeHtml(locationParts.join(' · '))}</span>
        <p>${escapeHtml(problem.message)}</p>
      </div>
    </div>`;
}

function renderNotFound(id) {
  document.title = t('notFound.docTitle');
  const body = escapeHtml(t('notFound.body')).replace(
    '{id}',
    `<code>${escapeHtml(id)}</code>`,
  );
  app.innerHTML = `
    <div class="not-found">
      <p class="eyebrow">${escapeHtml(t('notFound.eyebrow'))}</p>
      <h1>${escapeHtml(t('notFound.title'))}</h1>
      <p>${body}</p>
      <a class="button" href="#/">${escapeHtml(t('notFound.back'))}</a>
    </div>`;
}

/**
 * messageKey and hintKey are i18n keys (their strings may contain markup);
 * rawMessage is an untranslated error message, shown escaped.
 */
function renderFatal(messageKey, hintKey = null, rawMessage = '') {
  lastFatal = [messageKey, hintKey, rawMessage];
  const message = messageKey ? t(messageKey) : rawMessage;
  app.innerHTML = `
    <div class="fatal-state">
      <p class="eyebrow">${escapeHtml(t('fatal.eyebrow'))}</p>
      <h1>${escapeHtml(t('fatal.title'))}</h1>
      <p>${escapeHtml(message)}</p>
      ${hintKey ? `<p class="fatal-hint">${t(hintKey)}</p>` : ''}
      <p class="fatal-hint">${t('fatal.validate')}</p>
    </div>`;
}
