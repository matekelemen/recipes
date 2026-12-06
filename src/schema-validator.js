/**
 * A deliberately small JSON Schema validator for the subset used by this
 * project's schemas. It keeps the catalogue dependency-free while making
 * schema/recipe.schema.json the single source of truth for the data model.
 *
 * Supported keywords:
 *   $ref, type, required, properties, additionalProperties, items,
 *   minItems, maxItems, uniqueItems, minLength, maxLength, pattern,
 *   enum, const, minimum, maximum, exclusiveMinimum, exclusiveMaximum,
 *   allOf.
 */

export function validate(schema, data) {
  const errors = [];
  const root = schema;

  function fail(segments, message) {
    errors.push({
      path: segments.length ? segments.join('.') : '(root)',
      message,
    });
  }

  function resolveRef(ref) {
    if (typeof ref !== 'string' || !ref.startsWith('#/')) {
      throw new Error(`Unsupported $ref "${ref}". Only local references are supported.`);
    }
    let node = root;
    for (const rawPart of ref.slice(2).split('/')) {
      const part = rawPart.replace(/~1/g, '/').replace(/~0/g, '~');
      node = node?.[part];
    }
    if (node === undefined) throw new Error(`Unresolvable $ref "${ref}".`);
    return node;
  }

  function check(node, value, segments) {
    if (!node || typeof node !== 'object') return;

    if (node.$ref) {
      check(resolveRef(node.$ref), value, segments);
      return;
    }

    if (Array.isArray(node.allOf)) {
      for (const subSchema of node.allOf) check(subSchema, value, segments);
    }

    if (node.type !== undefined && !matchesType(node.type, value)) {
      fail(
        segments,
        `expected ${describeTypes(node.type)}, got ${valueType(value)}`,
      );
      return;
    }

    if (Object.prototype.hasOwnProperty.call(node, 'const') && value !== node.const) {
      fail(segments, `must be ${JSON.stringify(node.const)}`);
    }

    if (Array.isArray(node.enum) && !node.enum.some((candidate) => Object.is(candidate, value))) {
      fail(segments, `must be one of ${node.enum.map((item) => JSON.stringify(item)).join(', ')}`);
    }

    if (typeof value === 'string') {
      const length = [...value].length;
      if (typeof node.minLength === 'number' && length < node.minLength) {
        fail(segments, `must be at least ${node.minLength} character(s) long`);
      }
      if (typeof node.maxLength === 'number' && length > node.maxLength) {
        fail(segments, `must be at most ${node.maxLength} character(s) long`);
      }
      if (typeof node.pattern === 'string') {
        const pattern = new RegExp(node.pattern);
        if (!pattern.test(value)) {
          fail(segments, `must match the pattern ${node.pattern}`);
        }
      }
    }

    if (typeof value === 'number') {
      if (typeof node.minimum === 'number' && value < node.minimum) {
        fail(segments, `must be at least ${node.minimum}`);
      }
      if (typeof node.maximum === 'number' && value > node.maximum) {
        fail(segments, `must be at most ${node.maximum}`);
      }
      if (typeof node.exclusiveMinimum === 'number' && value <= node.exclusiveMinimum) {
        fail(segments, `must be greater than ${node.exclusiveMinimum}`);
      }
      if (typeof node.exclusiveMaximum === 'number' && value >= node.exclusiveMaximum) {
        fail(segments, `must be less than ${node.exclusiveMaximum}`);
      }
    }

    if (Array.isArray(value)) {
      if (typeof node.minItems === 'number' && value.length < node.minItems) {
        fail(segments, `must contain at least ${node.minItems} item(s)`);
      }
      if (typeof node.maxItems === 'number' && value.length > node.maxItems) {
        fail(segments, `must contain at most ${node.maxItems} item(s)`);
      }
      if (node.uniqueItems === true) {
        const seen = new Set();
        for (const item of value) {
          const serialized = JSON.stringify(item);
          if (seen.has(serialized)) {
            fail(segments, 'must not contain duplicate items');
            break;
          }
          seen.add(serialized);
        }
      }
      if (node.items && typeof node.items === 'object') {
        value.forEach((item, index) => check(node.items, item, [...segments, String(index)]));
      }
    }

    if (isPlainObject(value)) {
      if (Array.isArray(node.required)) {
        for (const required of node.required) {
          if (!Object.prototype.hasOwnProperty.call(value, required)) {
            fail([...segments, required], 'is required');
          }
        }
      }

      const properties = node.properties ?? {};
      for (const [key, child] of Object.entries(properties)) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          check(child, value[key], [...segments, key]);
        }
      }

      if (node.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!Object.prototype.hasOwnProperty.call(properties, key)) {
            fail([...segments, key], `is not an allowed property (allowed: ${Object.keys(properties).join(', ') || 'none'})`);
          }
        }
      } else if (node.additionalProperties && typeof node.additionalProperties === 'object') {
        for (const key of Object.keys(value)) {
          if (!Object.prototype.hasOwnProperty.call(properties, key)) {
            check(node.additionalProperties, value[key], [...segments, key]);
          }
        }
      }
    }
  }

  check(schema, data, []);
  return errors;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function matchesType(type, value) {
  if (Array.isArray(type)) return type.some((item) => matchesType(item, value));
  switch (type) {
    case 'null':
      return value === null;
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isPlainObject(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    default:
      return true;
  }
}

function valueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'object') return 'object';
  return typeof value;
}

function describeTypes(type) {
  if (Array.isArray(type)) return type.join(' or ');
  return type;
}
