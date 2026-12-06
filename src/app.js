import { buildCatalogue } from './catalogue.js';
import { validate } from './schema-validator.js';
import { createSearchState } from './search.js';
import { renderCatalogueView } from './ui/catalogue-view.js';
import { renderRecipeView } from './ui/recipe-view.js';
import { escapeHtml, pluralize } from './ui/dom.js';

const app = document.querySelector('#app');
const diagnostics = document.querySelector('#diagnostics');

const state = {
  catalogue: null,
  search: createSearchState(),
  portions: new Map(),
};

start();

async function start() {
  if (location.protocol === 'file:') {
    renderFatal(
      'This catalogue loads recipe files with fetch, so it needs a local web server.',
      'Run <code>python3 -m http.server 8080</code> in this folder, then open <code>http://localhost:8080</code>.',
    );
    return;
  }

  app.innerHTML = `
    <div class="loading-state">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>Loading the recipe files…</p>
    </div>`;

  try {
    const [recipeSchema, manifestSchema, units, manifest] = await Promise.all([
      fetchJson('schema/recipe.schema.json'),
      fetchJson('schema/manifest.schema.json'),
      fetchJson('data/units.json'),
      fetchJson('recipes/manifest.json'),
    ]);

    const manifestErrors = validate(manifestSchema, manifest);
    if (manifestErrors.length > 0) {
      throw new Error(
        `recipes/manifest.json: ${manifestErrors.map((error) => `${error.path}: ${error.message}`).join('; ')}`,
      );
    }

    const entries = await loadRecipeFiles(manifest.recipes);
    const catalogue = buildCatalogue(entries, { schema: recipeSchema, units });
    state.catalogue = catalogue;

    renderDiagnostics(catalogue);
    route();
    window.addEventListener('hashchange', () => {
      route();
      window.scrollTo(0, 0);
    });
  } catch (error) {
    renderFatal(error.message);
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

    document.title = `${recipe.title} · Recipe Catalogue`;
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

  document.title = 'Recipe catalogue';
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
    summaryParts.push(
      `${failedFiles} recipe ${pluralize(failedFiles, 'file')} could not be loaded`,
    );
  }
  if (warnings.length > 0) {
    summaryParts.push(`${warnings.length} ${pluralize(warnings.length, 'warning')}`);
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
      <p class="diagnostics-footnote">Invalid files are skipped; the rest of the catalogue still loads.</p>
    </details>`;
}

function diagnosticItem(problem, level) {
  const locationParts = [
    problem.file,
    problem.line ? `line ${problem.line}` : '',
    problem.path ? problem.path : '',
  ].filter(Boolean);

  return `
    <div class="diagnostic diagnostic--${level}">
      <span class="diagnostic-level">${level === 'error' ? 'error' : 'warning'}</span>
      <div>
        <span class="diagnostic-location">${escapeHtml(locationParts.join(' · '))}</span>
        <p>${escapeHtml(problem.message)}</p>
      </div>
    </div>`;
}

function renderNotFound(id) {
  document.title = 'Recipe not found · Recipe catalogue';
  app.innerHTML = `
    <div class="not-found">
      <p class="eyebrow">404 · Recipe not found</p>
      <h1>That recipe is not on the shelf.</h1>
      <p>No recipe with the id <code>${escapeHtml(id)}</code> was loaded. It may have failed validation — check the diagnostics above.</p>
      <a class="button" href="#/">Back to the catalogue</a>
    </div>`;
}

function renderFatal(message, hint = '') {
  app.innerHTML = `
    <div class="fatal-state">
      <p class="eyebrow">Could not start</p>
      <h1>The catalogue could not load.</h1>
      <p>${escapeHtml(message)}</p>
      ${hint ? `<p class="fatal-hint">${hint}</p>` : ''}
      <p class="fatal-hint">You can also validate the files from a terminal with <code>npm run validate</code>.</p>
    </div>`;
}
