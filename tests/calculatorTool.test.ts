import { describe, expect, it } from 'vitest';
import { evaluateMathExpression } from '../server/src/tools/calculator.tool.js';

describe('Calculator Tool (Deterministic Math Parser)', () => {
  it('evaluates operator precedence and parentheses accurately', () => {
    expect(evaluateMathExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateMathExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluateMathExpression('(1250 - 980) / 980 * 100')).toBeCloseTo(27.55102, 4);
  });

  it('supports exponents and built-in math functions', () => {
    expect(evaluateMathExpression('2 ^ 5')).toBe(32);
    expect(evaluateMathExpression('sqrt(144) + round(3.6)')).toBe(16);
    expect(evaluateMathExpression('max(12, 45, 7) - min(3, 9)')).toBe(42);
    expect(evaluateMathExpression('pow(1.14, 5) * 12000')).toBeCloseTo(23104.97498, 3);
  });

  it('rejects division by zero and negative sqrt domain errors', () => {
    expect(() => evaluateMathExpression('10 / 0')).toThrow(/Division by zero/);
    expect(() => evaluateMathExpression('sqrt(-9)')).toThrow(/non-negative/);
  });

  it('blocks arbitrary identifiers and code injection attempts', () => {
    expect(() => evaluateMathExpression('process.exit(1)')).toThrow();
    expect(() => evaluateMathExpression('eval("2+2")')).toThrow();
    expect(() => evaluateMathExpression('require("fs")')).toThrow();
  });
});
