import { describe, expect, it } from 'vitest';

// Core must stay pure: no renderer, no physics engine, no browser. Browser
// globals are stopped by tsconfig.core.json; this test stops imports.
const coreFiles = import.meta.glob<string>('../src/core/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const importPattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

function importsOf(source: string): string[] {
  return [...source.matchAll(importPattern)].map((match) => match[1] ?? '');
}

/** True when a relative import, resolved from the given file, leaves src/core. */
function leavesCore(file: string, specifier: string): boolean {
  const parts = file.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return !parts.join('/').startsWith('../src/core/');
}

describe('Core layer', () => {
  it('is found by the test', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThan(0);
  });

  it('imports nothing outside src/core', () => {
    const violations: string[] = [];

    for (const [file, source] of Object.entries(coreFiles)) {
      const isTest = file.endsWith('.test.ts');
      for (const specifier of importsOf(source)) {
        if (isTest && specifier === 'vitest') continue;
        const isRelative = specifier.startsWith('.');
        if (!isRelative || leavesCore(file, specifier)) {
          violations.push(`${file} imports '${specifier}'`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
