# Recipe Catalogue

A small, file-backed recipe catalogue. Recipes are hand-written `.recipe` files, validated against a JSON Schema, and loaded by a zero-dependency web app. There is no build step and no framework.

## Run it

This is a static site: there is no build step, no bundler and no `node_modules`. Any static file server works. Browsers cannot `fetch` local files from `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8080
```

Then open <http://localhost:8080>.

`npm` is optional. `npm run serve` is only a convenience alias for the Python command above. You can also host the folder on GitHub Pages, nginx or any other static host.

## Validate and test

The website itself does not need npm or Node. The CLI checks do:

```sh
npm run validate     # or: node tools/validate.js
npm test             # or: node --test tests/*.test.js
```

`validate` parses every file listed in `recipes/manifest.json`, validates it against `schema/recipe.schema.json`, checks units and linked-recipe references, and reports unlisted `.recipe` files. Use `npm run validate:strict` if warnings should also fail.

## Features

- **Files as the source of truth.** Add a `.recipe` file, list it in `recipes/manifest.json`, reload.
- **Scalable portions.** Every amount is multiplied by `target portions / recipe servings`. Linked recipes scale with their parent.
- **Linked recipes.** An ingredient can point at another recipe by id, in portion units. Both bolognese and lasagne point at the same ragù file.
- **Ingredients and method separated.** Ingredients live in their own column; preparation is a numbered method.
- **Tags per category.** Method, cuisine, temperature and diet values are grouped separately. Ingredient tags are derived automatically.
- **Tag search.** Include, exclude, “any”, “all”, “fully covered”, “only these” and best-fit ordering. A tag filter makes large categories — especially ingredients — quick to navigate. The allowed tag sets are built by scanning the recipe files at load time — there is no hard-coded tag list.
- **Schema validation.** A dependency-free JSON Schema validator runs the same checks in the browser and in the CLI.
- **English / 中文.** A switch in the header changes the interface and recipe language. The choice is remembered; the first visit follows the browser language. Untranslated recipes fall back to English.
- **Robust loading.** One bad recipe is skipped and shown in a diagnostics panel; the rest of the catalogue still works. Missing or circular links are warnings, not crashes.

## The `.recipe` format

The format is a deliberately small, line-oriented subset of YAML-like syntax. It is strict enough to give exact line numbers and pleasant enough to write by hand.

```recipe
# Comments occupy their own line.

id: lasagne
title: Lasagne alla bolognese
servings: 6
time: 1 h 15 min
description: Layers of pasta, ragù, béchamel and parmesan.

tags:
  method: oven-bake
  cuisine: italian
  temperature: hot
  diet: meat

ingredients:
- 4 portion | ragù @ragu
- 12 | lasagne sheets
- 1 l | béchamel
- 200 g | mozzarella | torn into pieces
- q.s. | salt

steps:
- Preheat the oven to 180 °C.
- Layer the ragù, pasta and béchamel.
- Bake until golden.
```

### Rules

- Metadata is `key: value`, one property per line, before the first section.
- The sections are `tags:`, `ingredients:` and `steps:`. They may appear in any order, but conventionally appear in that order, and each may appear only once. Section headers start at the beginning of a line.
- `tags:` contains `category: value` lines. Multiple values in one category are comma-separated: `method: simmer, assemble`.
- Ingredients are list items with the shape:
  `- amount [unit] | name | optional note`
- An ingredient that links another recipe ends its name with `@recipe-id`:
  `- 4 portion | ragù @ragu`
- Steps are `- text` lines. A continuation line must be indented; it is appended to the previous step with a newline.
- Blank lines and lines that start with `#` are ignored.
- Values are trimmed. Avoid `|` inside ingredient names and notes; it is the field separator.

### Metadata

| Key | Required | Notes |
| --- | --- | --- |
| `id` | yes | URL-safe id, lowercase kebab-case. Used by links. |
| `title` | yes | Display name. |
| `servings` | yes | Number of portions the written quantities make. |
| `time` | no | Free-form, e.g. `2 h 30 min`. |
| `description` | no | Short introduction. |
| `source` | no | Where the recipe came from. |
| `tags` | no | Grouped tag categories. |
| `ingredients` | yes | At least one. |
| `steps` | yes | At least one. |

### Amounts

Amounts may be written as integers (`2`), decimals (`1.5` or `1,5`), fractions (`1/2`) or mixed fractions (`1 1/2`).

`q.s.` means “as needed” / “to taste”. It is shown without a quantity and never scaled:

```recipe
- q.s. | salt
```

Units are optional. A unitless amount is a count: `- 12 | lasagne sheets`.

### Units

Units live in `data/units.json`, not in the parser. Canonical ids include `mg`, `g`, `kg`, `ml`, `cl`, `dl`, `l`, `tsp`, `tbsp`, `cup`, `piece`, `clove`, `can`, `sheet`, `slice`, `sprig`, `bunch`, `stalk`, `pinch`, `handful` and `portion`.

The alias table accepts common variants: `grams`, `kilograms`, `litres`, `tablespoons`, `servings`, and so on.

Display logic:

- Mass is shown in `g` or `kg` when it reaches 1000 g.
- Volume is shown in `ml` or `l`; spoons and cups stay in their authored unit.
- Counts use sensible fractions (`1½ cloves`, `⅔ cup`).
- A unit that is missing or `q.s.` is handled gracefully.

### Linked recipes

An ingredient with `@id` points at another recipe. It must be measured in `portion` units:

```recipe
- 4 portion | ragù @ragu
```

The link does two things:

1. The ingredient becomes a link to the full recipe.
2. The linked recipe’s ingredients can be expanded inline, scaled to the requested number of portions.

If lasagne is scaled from 6 to 12 portions, its `4 portion` ragù becomes `8 portions`; the expanded ragù ingredients are then scaled by `8 / 4 = 2`.

Missing links are warnings. Circular links are detected, reported once, and expansion stops safely.

### Translations (中文)

Each recipe has an English file and an optional Chinese file next to it, both listed in `recipes/manifest.json`:

```text
recipes/sesame-dressing_en.recipe   the recipe: amounts, servings, tags, English text
recipes/sesame-dressing_cn.recipe   Chinese text only
```

The files are paired by name. The `_cn` file uses the same syntax but holds only text: `title`, `description`, `time`, `source`, the ingredient names, and the steps.

```recipe
# sesame-dressing_cn.recipe
title: 芝麻沙拉酱
description: 不加蛋黄酱，照样好吃的沙拉酱。
time: 20 分钟

ingredients:
- 白芝麻
- 大蒜 | 拍碎

steps:
- 用平底锅把芝麻炒香。
```

- Write one `name` or `name | note` line per ingredient of the English file, in the same order. Amounts, units, servings and tags always come from the English file, and unit names are translated automatically.
- If the ingredient counts differ, the Chinese ingredient names are ignored and a warning is shown. Anything missing falls back to English, and a recipe without a `_cn` file is shown in English.
- Tag values (`air-fry`, `chinese`…), tag categories and unit names are translated in `data/i18n.json`. Add an entry there when you introduce a new tag; untranslated tags are shown as written.
- Interface text lives in `src/i18n.js`.

### Tags

Tag categories are declared in `schema/recipe.schema.json`:

- `method` — e.g. `simmer`, `oven-bake`
- `cuisine` — e.g. `italian`
- `temperature` — e.g. `hot`, `cold`
- `diet` — e.g. `meat`, `vegetarian`, `vegan`

Values are slugified when parsed (`Oven bake` → `oven-bake`) and matched case-insensitively. Tag values are always **displayed in lower case**; category headings keep their normal case. **The allowed values are not hard-coded**: the catalogue scans all loaded recipes, counts each value, and builds the tag picker from the result. A “Find a tag” box filters the picker as the list grows.

Ingredients become tags automatically, in an `ingredient` category. The tag value comes from the ingredient name (or the referenced recipe id), so `800 g | tomato passata` contributes `ingredient:tomato-passata`. The catalogue shows these in a collapsible “Ingredients · auto” group.

## Search semantics

Tag chips cycle through three states: **off → include (+) → exclude (−) → off**.

- **Any tag** — a recipe must match at least one included tag.
- **All tags** — a recipe must match every included tag.
- **Fully covered** — for every category with selected tags, the recipe may not carry any tag outside the selection. Extra selected tags are fine. This is the “cook with what I have” mode: select the ingredients in your fridge and only recipes whose ingredients are all covered remain. It is also useful for categories: select `simmer` and `oven-bake` and both kinds of recipe pass, because neither has an unselected method.
- **Only these** — like fully covered, but also requires every included tag to match. Ingredient tags are exempt from the “no other tags” part; otherwise selecting one ingredient would require a recipe to contain *only* that ingredient.
- **Excluded tags** — always remove matching recipes, regardless of the match mode.
- **Best fit** — sort by the number of included tags that match, then by title. The text search covers titles, descriptions, tags, ingredient names and steps.

## Schema

`schema/recipe.schema.json` is a JSON Schema (draft 2020-12 subset) describing the parsed recipe object. `schema/translation.schema.json` describes a parsed `_cn` file, and `schema/manifest.schema.json` describes the manifest.

`src/schema-validator.js` implements the subset used by the schemas with no dependencies. The browser and `tools/validate.js` use the same validator and the same `buildCatalogue` pipeline, so a file that passes the CLI behaves the same online.

To add a unit, edit `data/units.json`. To add a tag category, add it to the schema’s `tags.properties` — the UI reads the category label from there.

## Adding a recipe

1. Create `recipes/my-recipe_en.recipe` (and optionally `recipes/my-recipe_cn.recipe`).
2. Add the filenames to `recipes/manifest.json`.
3. Run `npm run validate`.
4. Reload the catalogue.

## Project layout

```text
index.html                 static shell
assets/styles.css          all styling (light/dark, responsive, print)
assets/favicon.svg
src/app.js                 bootstrap, routing, diagnostics, portion state, language switch
src/i18n.js                interface strings (en/zh) and translation helpers
src/parser.js              .recipe parser
src/schema-validator.js    small JSON Schema validator
src/units.js               unit aliases, scaling, fraction formatting
src/catalogue.js           validation pipeline, ingredient tags, link checks
src/search.js              text + tag search and fit ordering
src/ui/                    catalogue and recipe views
schema/                    recipe and manifest schemas
data/units.json            unit definitions and aliases
data/i18n.json             tag, category and unit translations
recipes/                   demo recipes + manifest
tools/validate.js          CLI validation
tests/                     parser, schema, catalogue, scaling and search tests
```

## Notes

- No third-party JavaScript libraries, fonts, images or network requests. Everything is local.
- The demo uses integer servings. The portion input also accepts other positive numbers, although kitchen quantities are usually nicest at whole portions.
- Light and dark themes follow `prefers-color-scheme`; the recipe page has a print stylesheet.
