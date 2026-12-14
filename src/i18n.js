/**
 * Interface language support (English / 简体中文).
 *
 * - UI strings live in STRINGS below. A value is either a string with
 *   {placeholders} or a function of the params (for plurals).
 * - Recipe content is localised by the optional `i18n` block a .recipe file
 *   may carry (title.zh:, ingredients.zh:, steps.zh: ...). Anything missing
 *   falls back to the authored (English) text.
 * - Tag values and unit names are translated from data/i18n.json.
 */

export const LANGUAGES = [
  { code: 'en', label: 'EN', name: 'English', htmlLang: 'en' },
  { code: 'zh', label: '中文', name: '简体中文', htmlLang: 'zh-CN' },
];

const STORAGE_KEY = 'recipe-catalogue:lang';
const plural = (count, one, many = `${one}s`) => (count === 1 ? one : many);

const STRINGS = {
  en: {
    'site.title': 'Recipe catalogue',
    'site.brand': 'Recipe Catalogue',
    'site.skip': 'Skip to content',
    'nav.catalogue': 'Catalogue',
    'nav.format': 'Format',
    'nav.primary': 'Primary',
    'lang.switch': 'Language',
    'noscript.eyebrow': 'JavaScript required',
    'noscript.title': 'The catalogue needs JavaScript.',
    'noscript.body': 'Recipes are loaded and validated in the browser. Enable JavaScript and reload the page.',

    'loading': 'Loading the recipe files…',
    'fatal.eyebrow': 'Could not start',
    'fatal.title': 'The catalogue could not load.',
    'fatal.validate': 'You can also validate the files from a terminal with <code>npm run validate</code>.',
    'fatal.file': 'This catalogue loads recipe files with fetch, so it needs a local web server.',
    'fatal.fileHint': 'Run <code>python3 -m http.server 8080</code> in this folder, then open <code>http://localhost:8080</code>.',
    'notFound.docTitle': 'Recipe not found · Recipe catalogue',
    'notFound.eyebrow': '404 · Recipe not found',
    'notFound.title': 'That recipe is not on the shelf.',
    'notFound.body': 'No recipe with the id {id} was loaded. It may have failed validation — check the diagnostics above.',
    'notFound.back': 'Back to the catalogue',

    'diag.failed': ({ count }) => `${count} recipe ${plural(count, 'file')} could not be loaded`,
    'diag.warnings': ({ count }) => `${count} ${plural(count, 'warning')}`,
    'diag.error': 'error',
    'diag.warning': 'warning',
    'diag.line': 'line {line}',
    'diag.footnote': 'Invalid files are skipped; the rest of the catalogue still loads.',

    'cat.recipeCount': ({ count }) => `${count} ${plural(count, 'recipe')}`,
    'cat.searchPanel': 'Search the catalogue',
    'cat.find': 'Find a recipe',
    'cat.reset': 'Reset',
    'cat.search': 'Search',
    'cat.searchPlaceholder': 'Title, ingredient, step…',
    'cat.tags': 'Tags',
    'cat.tagsAvailable': ({ count }) => `${count} available`,
    'cat.tagsShown': ({ count }) => `${count} ${plural(count, 'tag')} shown`,
    'cat.findTag': 'Find a tag',
    'cat.filterTags': 'Filter tags…',
    'cat.include': 'include',
    'cat.exclude': 'exclude',
    'cat.noTags': 'No tags were found in the recipe files.',
    'cat.noTagMatch': 'No tags match “{query}”.',
    'cat.results': 'Recipe results',
    'cat.recipes': 'Recipes',
    'cat.match': 'Match',
    'cat.mode.any': 'Any tag',
    'cat.mode.all': 'All tags',
    'cat.mode.covered': 'Fully covered',
    'cat.mode.only': 'Only these',
    'cat.sort': 'Sort',
    'cat.sort.fit': 'Best fit',
    'cat.sort.title': 'A–Z',
    'cat.hint.any': 'Showing recipes that match at least one included tag.',
    'cat.hint.all': 'Showing recipes that match every included tag.',
    'cat.hint.covered':
      'Showing recipes whose tags in every selected category are all included. Extra selected tags are fine — this is the “cook with what I have” mode.',
    'cat.hint.only':
      'Showing recipes that match every included tag and carry no other tags in those categories. Ingredient tags are not restricted.',
    'cat.hint.none':
      'Select tags to narrow the catalogue. Match modes apply to the included tags; “Fully covered” is useful for cooking with what you have.',
    'cat.empty.eyebrow': 'Nothing on the shelf',
    'cat.empty.title': 'No recipes match.',
    'cat.empty.body': 'Try removing a tag or widening the match mode.',
    'cat.empty.reset': 'Reset search',
    'cat.someOf': ({ shown, total }) => `${shown} of ${total} ${plural(total, 'recipe')}`,
    'cat.all': ({ total }) => `All ${total} ${plural(total, 'recipe')}`,
    'cat.selection': '{included} included · {excluded} excluded',
    'cat.noSelection': 'No tags selected',
    'cat.matched': ({ score, total }) => `${score}/${total} ${plural(total, 'tag')} matched`,
    'cat.serves': 'Serves {count}',
    'cat.view': 'View recipe',
    'cat.auto': 'auto',
    'chip.included': '{label}: included — click to exclude',
    'chip.excluded': '{label}: excluded — click to clear',
    'chip.off': '{label}: click to include',

    'recipe.back': 'All recipes',
    'recipe.linkedCount': ({ count }) => `${count} linked ${plural(count, 'recipe')}`,
    'recipe.source': 'Source',
    'recipe.sourceNamed': 'Source: {source}',
    'recipe.searchTag': 'Search recipes tagged {category}: {label}',
    'recipe.scale': 'Scale this recipe',
    'recipe.portionSetter': 'Portion setter',
    'recipe.decrease': 'Decrease portions',
    'recipe.increase': 'Increase portions',
    'recipe.portionCount': 'Number of portions',
    'recipe.portions': 'portions',
    'recipe.reset': 'Reset',
    'recipe.ingredients': 'Ingredients',
    'recipe.method': 'Method',
    'recipe.steps': ({ count }) => `${count} ${plural(count, 'step')}`,
    'recipe.base': 'Base recipe: {portions}.',
    'recipe.scaled': 'Scaled ×{factor} from {portions}.',
    'recipe.for': 'for {portions}',
    'recipe.toTaste': 'to taste',
    'recipe.linkedBadge': 'linked recipe',
    'recipe.missingLink': 'Linked recipe "{id}" is not available.',
    'recipe.circular': 'Circular reference to "{title}"; not expanded.',
    'recipe.nestLimit': 'Nested recipe limit reached. Open the linked recipe to see its ingredients.',
    'recipe.hideIngredients': 'Hide ingredients',
    'recipe.showIngredients': 'Show ingredients',
    'recipe.open': 'Open recipe',
    'recipe.usedHere': 'Recipes used here',
    'recipe.usedHereNote': 'Shared components, linked by id',
    'recipe.linkedRecipe': 'Linked recipe',
    'recipe.openShort': 'Open',
    'recipe.check': 'Check this recipe',
    'recipe.untranslated': 'This recipe has not been translated yet; it is shown in English.',
  },

  zh: {
    'site.title': '食谱目录',
    'site.brand': '食谱目录',
    'site.skip': '跳到正文',
    'nav.catalogue': '目录',
    'nav.format': '格式说明',
    'nav.primary': '主导航',
    'lang.switch': '语言',
    'noscript.eyebrow': '需要 JavaScript',
    'noscript.title': '食谱目录需要 JavaScript。',
    'noscript.body': '食谱在浏览器中加载和校验。请启用 JavaScript 后刷新页面。',

    'loading': '正在加载食谱文件…',
    'fatal.eyebrow': '无法启动',
    'fatal.title': '食谱目录加载失败。',
    'fatal.validate': '也可以在终端运行 <code>npm run validate</code> 校验文件。',
    'fatal.file': '本目录通过 fetch 加载食谱文件，需要一个本地 Web 服务器。',
    'fatal.fileHint': '在此文件夹中运行 <code>python3 -m http.server 8080</code>，然后打开 <code>http://localhost:8080</code>。',
    'notFound.docTitle': '未找到食谱 · 食谱目录',
    'notFound.eyebrow': '404 · 未找到食谱',
    'notFound.title': '书架上没有这道菜。',
    'notFound.body': '没有加载到 id 为 {id} 的食谱。它可能未通过校验——请查看上方的诊断信息。',
    'notFound.back': '返回目录',

    'diag.failed': ({ count }) => `${count} 个食谱文件无法加载`,
    'diag.warnings': ({ count }) => `${count} 条警告`,
    'diag.error': '错误',
    'diag.warning': '警告',
    'diag.line': '第 {line} 行',
    'diag.footnote': '无效的文件会被跳过，其余食谱仍可正常加载。',

    'cat.recipeCount': ({ count }) => `${count} 道食谱`,
    'cat.searchPanel': '搜索食谱',
    'cat.find': '查找食谱',
    'cat.reset': '重置',
    'cat.search': '搜索',
    'cat.searchPlaceholder': '菜名、食材、步骤…',
    'cat.tags': '标签',
    'cat.tagsAvailable': ({ count }) => `共 ${count} 个`,
    'cat.tagsShown': ({ count }) => `显示 ${count} 个标签`,
    'cat.findTag': '查找标签',
    'cat.filterTags': '筛选标签…',
    'cat.include': '包含',
    'cat.exclude': '排除',
    'cat.noTags': '食谱文件中没有标签。',
    'cat.noTagMatch': '没有与“{query}”匹配的标签。',
    'cat.results': '食谱结果',
    'cat.recipes': '食谱',
    'cat.match': '匹配',
    'cat.mode.any': '任一标签',
    'cat.mode.all': '全部标签',
    'cat.mode.covered': '完全覆盖',
    'cat.mode.only': '仅限所选',
    'cat.sort': '排序',
    'cat.sort.fit': '最匹配',
    'cat.sort.title': '按名称',
    'cat.hint.any': '显示至少匹配一个所选标签的食谱。',
    'cat.hint.all': '显示匹配所有所选标签的食谱。',
    'cat.hint.covered': '显示在每个已选类别中、所有标签都被选中的食谱。多选的标签不影响结果——适合“用手头食材做饭”。',
    'cat.hint.only': '显示匹配所有所选标签、且在这些类别中没有其他标签的食谱。食材标签不受此限制。',
    'cat.hint.none': '选择标签来缩小范围。匹配方式作用于“包含”的标签；“完全覆盖”适合用手头已有的食材做饭。',
    'cat.empty.eyebrow': '书架空空',
    'cat.empty.title': '没有符合条件的食谱。',
    'cat.empty.body': '试试去掉一个标签，或放宽匹配方式。',
    'cat.empty.reset': '重置搜索',
    'cat.someOf': ({ shown, total }) => `${shown} / ${total} 道食谱`,
    'cat.all': ({ total }) => `全部 ${total} 道食谱`,
    'cat.selection': '包含 {included} 个 · 排除 {excluded} 个',
    'cat.noSelection': '未选择标签',
    'cat.matched': ({ score, total }) => `匹配 ${score}/${total} 个标签`,
    'cat.serves': '{count} 人份',
    'cat.view': '查看食谱',
    'cat.auto': '自动',
    'chip.included': '{label}：已包含——点击改为排除',
    'chip.excluded': '{label}：已排除——点击清除',
    'chip.off': '{label}：点击包含',

    'recipe.back': '全部食谱',
    'recipe.linkedCount': ({ count }) => `${count} 个关联食谱`,
    'recipe.source': '来源',
    'recipe.sourceNamed': '来源：{source}',
    'recipe.searchTag': '搜索标签为 {category}：{label} 的食谱',
    'recipe.scale': '调整份量',
    'recipe.portionSetter': '份量',
    'recipe.decrease': '减少份数',
    'recipe.increase': '增加份数',
    'recipe.portionCount': '份数',
    'recipe.portions': '份',
    'recipe.reset': '重置',
    'recipe.ingredients': '食材',
    'recipe.method': '做法',
    'recipe.steps': ({ count }) => `共 ${count} 步`,
    'recipe.base': '原始份量：{portions}。',
    'recipe.scaled': '已从 {portions} 按 ×{factor} 换算。',
    'recipe.for': '{portions}用量',
    'recipe.toTaste': '适量',
    'recipe.linkedBadge': '关联食谱',
    'recipe.missingLink': '关联食谱“{id}”不可用。',
    'recipe.circular': '循环引用“{title}”，不再展开。',
    'recipe.nestLimit': '已达到嵌套层数上限。请打开关联食谱查看其食材。',
    'recipe.hideIngredients': '收起食材',
    'recipe.showIngredients': '展开食材',
    'recipe.open': '打开食谱',
    'recipe.usedHere': '用到的食谱',
    'recipe.usedHereNote': '通过 id 关联的共用配方',
    'recipe.linkedRecipe': '关联食谱',
    'recipe.openShort': '打开',
    'recipe.check': '请检查此食谱',
    'recipe.untranslated': '这道食谱还没有中文翻译，以下显示英文原文。',
  },
};

let current = detectLanguage();
let dictionary = {};
const listeners = new Set();

function detectLanguage() {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored && STRINGS[stored]) return stored;
  } catch {
    // Storage can be unavailable (private mode, file://); fall through.
  }
  const preferred = globalThis.navigator?.languages ?? [globalThis.navigator?.language ?? 'en'];
  return preferred.some((tag) => /^zh\b/i.test(tag ?? '')) ? 'zh' : 'en';
}

export function getLang() {
  return current;
}

export function setLang(lang) {
  if (!STRINGS[lang] || lang === current) return;
  current = lang;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // Not persisted; the choice still applies to this visit.
  }
  for (const listener of listeners) listener(lang);
}

export function onLangChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Load tag and unit translations (data/i18n.json). */
export function setDictionary(data) {
  dictionary = data ?? {};
}

/** Translate a UI string. */
export function t(key, params = {}) {
  const entry = STRINGS[current]?.[key] ?? STRINGS.en[key];
  if (entry === undefined) return key;
  if (typeof entry === 'function') return entry(params);
  return entry.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

/** A recipe field in the current language, falling back to the authored text. */
export function rt(recipe, field) {
  const localized = recipe.i18n?.[current]?.[field];
  return localized !== undefined ? localized : recipe[field];
}

export function recipeSteps(recipe) {
  return recipe.i18n?.[current]?.steps ?? recipe.steps;
}

export function ingredientName(recipe, index) {
  return recipe.i18n?.[current]?.ingredients?.[index]?.name ?? recipe.ingredients[index].name;
}

export function ingredientNote(recipe, index) {
  return recipe.i18n?.[current]?.ingredients?.[index]?.note ?? recipe.ingredients[index].note;
}

/** True when the current language is not English and the recipe has no translation for it. */
export function isUntranslated(recipe) {
  return current !== 'en' && !recipe.i18n?.[current];
}

/** Label for a tag category such as "method" or "ingredient". */
export function categoryLabel(key, fallback) {
  return dictionary[current]?.categories?.[key] ?? fallback;
}

/** Label for a tag value. Ingredient tags carry per-language labels. */
export function tagLabel(tag) {
  if (tag.labels?.[current]) return tag.labels[current];
  return dictionary[current]?.tags?.[tag.category]?.[tag.value] ?? tag.label;
}

/** Translate a display unit ("cloves", "tbsp", "portions"...). */
export function unitLabel(unit) {
  if (!unit) return unit;
  return dictionary[current]?.units?.[unit] ?? unit;
}

export function collator() {
  return new Intl.Collator(current === 'zh' ? 'zh-CN' : 'en', { sensitivity: 'base' });
}
