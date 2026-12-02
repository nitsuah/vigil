import { describe, expect, it } from 'vitest';
import { parseTestFile } from '@/lib/parsers/test-cases';

describe('parseTestFile', () => {
  it('counts basic test cases and skips method calls', () => {
    const source = "it('a', f); test('b', f); it.skip('c', f); test.only('d', f);";
    const result = parseTestFile(source);
    expect(result.tests).toBe(4);
    expect(result.describes).toBe(0);
  });

  it('ignores regex .test() and other method calls', () => {
    const source = "if (/x/.test(value)) run(); pattern.test(value);";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(0);
  });

  it('ignores method calls split by whitespace or a line break after the dot', () => {
    expect(parseTestFile('pattern. test(value); pattern.\n  test(value);')).toEqual({ tests: 0, describes: 0 });
  });

  it('counts each .each declaration once', () => {
    expect(parseTestFile("it.each([1])('a', f); test.each([2])('b', f);")).toEqual({ tests: 2, describes: 0 });
  });

  it('counts test.describe and test.describe.serial but not test.beforeEach', () => {
    const source = "test.describe('s', f); test.describe.serial('p', f); test.beforeEach(f); test.use({});";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(2);
  });

  it('does not count test.describe.configure, which sets options and declares nothing', () => {
    expect(parseTestFile("test.describe.configure({ mode: 'parallel' });")).toEqual({ tests: 0, describes: 0 });
  });

  it('counts describe and describe.skip', () => {
    const source = "describe('s', f); describe.skip('t', f);";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(2);
  });

  it('ignores commented-out test cases', () => {
    const source = "// it('x', f)";
    const result = parseTestFile(source);
    expect(result.tests).toBe(0);
    expect(result.describes).toBe(0);
  });
});
