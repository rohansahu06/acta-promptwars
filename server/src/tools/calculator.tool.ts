import { AppError } from '../middleware/errorHandler.js';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

const ALLOWED_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => {
    if (x < 0) throw new AppError(400, 'MATH_DOMAIN_ERROR', 'sqrt requires a non-negative input.');
    return Math.sqrt(x);
  },
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  log: (x) => {
    if (x <= 0) throw new AppError(400, 'MATH_DOMAIN_ERROR', 'log requires a positive input.');
    return Math.log(x);
  },
  log10: (x) => {
    if (x <= 0) throw new AppError(400, 'MATH_DOMAIN_ERROR', 'log10 requires a positive input.');
    return Math.log10(x);
  },
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i += 1;
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) {
        throw new AppError(400, 'INVALID_EXPRESSION', `Invalid numeric literal: ${numStr}`);
      }
      tokens.push({ type: 'number', value });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }
    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    throw new AppError(400, 'INVALID_EXPRESSION', `Unsupported character "${ch}" in expression.`);
  }

  return tokens;
}

export function evaluateMathExpression(expression: string): number {
  const cleaned = expression.trim();
  if (!cleaned || cleaned.length > 200) {
    throw new AppError(400, 'INVALID_EXPRESSION', 'Expression must be between 1 and 200 characters.');
  }

  const tokens = tokenize(cleaned);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*\/%]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new AppError(400, 'DIVISION_BY_ZERO', 'Division by zero is not allowed.');
        left /= right;
      } else {
        if (right === 0) throw new AppError(400, 'DIVISION_BY_ZERO', 'Modulo by zero is not allowed.');
        left %= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op') {
      const op = (peek() as { type: 'op'; value: string }).value;
      if (op === '+' || op === '-') {
        consume();
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const token = peek();
    if (!token) {
      throw new AppError(400, 'INVALID_EXPRESSION', 'Unexpected end of mathematical expression.');
    }

    if (token.type === 'number') {
      consume();
      return token.value;
    }

    if (token.type === 'paren' && token.value === '(') {
      consume();
      const value = parseExpression();
      const closing = consume();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new AppError(400, 'INVALID_EXPRESSION', 'Missing closing parenthesis.');
      }
      return value;
    }

    if (token.type === 'ident') {
      consume();
      if (peek()?.type === 'paren' && (peek() as { type: 'paren'; value: '(' | ')' }).value === '(') {
        const fn = ALLOWED_FUNCTIONS[token.value];
        if (!fn) {
          throw new AppError(400, 'UNSUPPORTED_FUNCTION', `Unsupported math function: ${token.value}`);
        }
        consume();
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { type: 'paren'; value: '(' | ')' }).value === ')')) {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        const closing = consume();
        if (!closing || closing.type !== 'paren' || closing.value !== ')') {
          throw new AppError(400, 'INVALID_EXPRESSION', `Missing closing parenthesis for ${token.value}().`);
        }
        if (args.length === 0) {
          throw new AppError(400, 'INVALID_EXPRESSION', `Function ${token.value}() requires at least one argument.`);
        }
        return fn(...args);
      }

      if (token.value in CONSTANTS) {
        return CONSTANTS[token.value];
      }

      throw new AppError(400, 'UNKNOWN_IDENTIFIER', `Unknown identifier "${token.value}" in math expression.`);
    }

    throw new AppError(400, 'INVALID_EXPRESSION', 'Invalid mathematical token sequence.');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new AppError(400, 'INVALID_EXPRESSION', 'Unexpected trailing tokens in mathematical expression.');
  }
  if (!Number.isFinite(result)) {
    throw new AppError(400, 'MATH_OVERFLOW', 'Calculation resulted in a non-finite value.');
  }

  return Math.round(result * 1_000_000_000) / 1_000_000_000;
}
