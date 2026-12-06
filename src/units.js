/**
 * Unit normalisation, scaling and display.
 *
 * Units are data, not code: see data/units.json. Recipes use canonical ids
 * (g, kg, ml, l, tsp, portion, ...), and the alias table makes hand-written
 * variants such as "grams" or "servings" forgiving.
 */

export class UnitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UnitError';
  }
}

export function normalizeUnit(raw, config) {
  if (raw === null || raw === undefined) return null;
  const key = String(raw).trim().toLowerCase().replace(/\.$/, '');
  if (key === '') return null;

  const aliases = config.aliases ?? {};
  const canonical = aliases[key] ?? (config.units[key] ? key : null);
  if (!canonical || !config.units[canonical]) {
    throw new UnitError(
      `Unknown unit "${raw}". Add it to data/units.json or use one of the known unit ids.`,
    );
  }
  return canonical;
}

/**
 * Scale an amount and choose a friendly display unit.
 * @returns {{value: string, unit: string}}
 */
export function formatQuantity(amount, unitName, config) {
  if (amount === null || amount === undefined) return { value: 'to taste', unit: '' };

  const unit = unitName ? config.units[unitName] : null;
  if (!unit) return { value: formatFraction(amount), unit: '' };

  if (unit.kind === 'mass') {
    const grams = amount * unit.factor;
    if (grams >= 1000) {
      return { value: formatDecimal(grams / 1000, 2), unit: 'kg' };
    }
    if (unitName === 'mg' && grams < 1) {
      return { value: formatDecimal(grams * 1000, 1), unit: 'mg' };
    }
    return {
      value: formatDecimal(grams, grams < 1 ? 2 : grams < 100 ? 1 : 0),
      unit: 'g',
    };
  }

  if (unit.kind === 'volume') {
    if (unit.fractional) {
      return { value: formatFraction(amount), unit: displayUnit(unit, amount) };
    }
    const millilitres = amount * unit.factor;
    if (millilitres >= 1000) {
      return { value: formatDecimal(millilitres / 1000, 2), unit: 'l' };
    }
    return {
      value: formatDecimal(millilitres, millilitres < 1 ? 2 : millilitres < 100 ? 1 : 0),
      unit: 'ml',
    };
  }

  return {
    value: formatFraction(amount),
    unit: displayUnit(unit, amount),
  };
}

function displayUnit(unit, amount) {
  if (unit.one && unit.many) {
    return amount <= 1 + 1e-9 ? unit.one : unit.many;
  }
  return unit.symbol ?? '';
}

function formatDecimal(value, digits) {
  return String(Number(value.toFixed(digits)));
}

const FRACTIONS = [
  [1 / 8, '⅛'],
  [1 / 6, '⅙'],
  [1 / 5, '⅕'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [2 / 5, '⅖'],
  [1 / 2, '½'],
  [3 / 5, '⅗'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [4 / 5, '⅘'],
  [5 / 6, '⅚'],
  [7 / 8, '⅞'],
];

/** Display common kitchen fractions as glyphs, and decimals otherwise. */
export function formatFraction(value) {
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) < 1e-9) return String(rounded);

  const whole = Math.floor(value + 1e-9);
  const remainder = value - whole;
  if (remainder > 0.98) return String(whole + 1);

  let best = null;
  for (const [fraction, glyph] of FRACTIONS) {
    const distance = Math.abs(remainder - fraction);
    if (!best || distance < best.distance) best = { fraction, glyph, distance };
  }

  if (best && best.distance <= 0.02) {
    return whole > 0 ? `${whole}${best.glyph}` : best.glyph;
  }

  return formatDecimal(value, 2);
}
