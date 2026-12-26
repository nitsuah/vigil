import { describe, expect, it } from 'vitest';
import { parseTestFile, isTestFile } from '@/lib/parsers/test-cases';

describe('parseTestFile', () => {
  it('counts simple test case', () => {
    const source = "it('simple test')";
    const result = parseTestFile(source);
    expect(result.tests).toBe(1);
    expect(result.describes).toBe(0);
  });

  it('counts multiple test cases', () => {
    const source = "it('a') test('b') it.skip('c')";
    const result = parseTestFile(source);
    expect(result.tests).toBe(3);
    expect(result.describes).toBe(0);
  });

  it('counts describe blocks', () => {
    const source = "describe('suite')";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(1);
  });

  it('counts test.describe blocks', () => {
    const source = "test.describe('suite')";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(1);
  });

  it('ignores commented test cases', () => {
    const source = "/* it('hidden') */ it('visible')";
    const result = parseTestFile(source);
    expect(result.tests).toBe(1);
    expect(result.describes).toBe(0);
  });
});

describe('isTestFile', () => {
  it('returns true for files with .test extension', () => {
    expect(isTestFile('__tests__/folder')).toBe(true);
    expect(isTestFile('example.test.ts')).toBe(true);
  });

  it('returns false for files without test extensions', () => {
    expect(isTestFile('my-test.js')).toBe(false);
    expect(isTestFile('example.test.ts')).toBe(true);
  });
});
