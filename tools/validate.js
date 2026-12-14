#!/usr/bin/env node
/**
 * Validate every recipe in the manifest from the command line.
 *
 *   node tools/validate.js
 *   node tools/validate.js --strict   # warnings also fail
 *
 * This uses exactly the same parser, schema validator and cross-reference
 * checks as the browser catalogue.
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCatalogue } from '../src/catalogue.js';
import { validate } from '../src/schema-validator.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');

try {
  const [recipeSchema, translationSchema, manifestSchema, units, manifest] = await Promise.all([
    readJson('schema/recipe.schema.json'),
    readJson('schema/translation.schema.json'),
    readJson('schema/manifest.schema.json'),
    readJson('data/units.json'),
    readJson('recipes/manifest.json'),
  ]);

  const manifestErrors = validate(manifestSchema, manifest);
  if (manifestErrors.length > 0) {
    for (const error of manifestErrors) {
      printProblem('error', { file: 'recipes/manifest.json', path: error.path, message: error.message });
    }
    finish({ errors: manifestErrors.length, warnings: 0, recipes: 0 });
    process.exit(1);
  }

  const listed = new Set(manifest.recipes);
  const onDisk = (await readdir(path.join(root, 'recipes')))
    .filter((file) => file.endsWith('.recipe'))
    .sort();
  const unlisted = onDisk.filter((file) => !listed.has(file));

  const entries = await Promise.all(
    manifest.recipes.map(async (file) => {
      try {
        return {
          file,
          source: await readFile(path.join(root, 'recipes', file), 'utf8'),
        };
      } catch (error) {
        return { file, error: error.message };
      }
    }),
  );

  const catalogue = buildCatalogue(entries, { schema: recipeSchema, translationSchema, units });
  const warnings = [
    ...catalogue.warnings,
    ...unlisted.map((file) => ({
      file,
      message: 'This .recipe file is not listed in recipes/manifest.json and will not appear in the catalogue.',
    })),
  ];

  for (const error of catalogue.errors) {
    printProblem('error', error);
  }
  for (const warning of warnings) {
    printProblem('warning', warning);
  }

  finish({
    errors: catalogue.errors.length,
    warnings: warnings.length,
    recipes: catalogue.recipes.length,
  });
} catch (error) {
  console.error(`\n✗ ${error.message}\n`);
  process.exitCode = 1;
}

async function readJson(relativePath) {
  const text = await readFile(path.join(root, relativePath), 'utf8');
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${relativePath}: invalid JSON (${error.message})`);
  }
}

function printProblem(level, problem) {
  const location = [
    problem.file,
    problem.line ? `line ${problem.line}` : '',
    problem.path ? problem.path : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const color = level === 'error' ? '\u001b[31m' : '\u001b[33m';
  const symbol = level === 'error' ? '✗' : '!';
  console.log(`${color}${symbol}\u001b[0m ${location}\n  ${problem.message}`);
}

function finish({ errors, warnings, recipes }) {
  if (errors === 0 && (!strict || warnings === 0)) {
    console.log(
      `\n\u001b[32m✓\u001b[0m ${recipes} ${recipes === 1 ? 'recipe' : 'recipes'} validated · ${errors} errors · ${warnings} warnings\n`,
    );
  } else {
    console.log(
      `\n\u001b[31m✗\u001b[0m validation failed · ${recipes} ${recipes === 1 ? 'recipe' : 'recipes'} loaded · ${errors} errors · ${warnings} warnings${strict ? ' (strict)' : ''}\n`,
    );
    process.exitCode = 1;
  }
}
