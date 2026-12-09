import {
  definiteIntegral,
  derivativeAt,
  differentiateAst,
  evalAst,
  formatAst,
  hasAnyVariable,
  integrateAst,
  parseAst,
  simplifyAst,
} from './calculusEngine';
import { GREEK_VARIABLE_SYMBOLS } from './greekAlphabet';

export type AngleMode = 'DEG' | 'RAD' | 'GRAD';

type Token =
  | { type: 'number'; value: number }
  | { type: 'const'; name: 'pi' | 'e'; value: number }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' | 'mod' }
  | { type: 'func'; name: FuncName }
  | { type: 'postfix'; op: '!' | '%' | '°' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export type FuncName =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'sinh'
  | 'cosh'
  | 'tanh'
  | 'log'
  | 'ln'
  | 'sqrt'
  | 'cbrt'
  | 'abs'
  | 'exp'
  | 'deg2rad'
  | 'rad2deg'
  | 'deg2grad'
  | 'grad2deg'
  | 'rad2grad'
  | 'grad2rad';

const FUNCTIONS = new Set<string>([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'sqrt',
  'cbrt',
  'abs',
  'exp',
  'deg2rad',
  'rad2deg',
  'deg2grad',
  'grad2deg',
  'rad2grad',
  'grad2rad',
]);

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    throw new Error('Factorial requires a non-negative integer');
  }
  if (n > 170) {
    throw new Error('Factorial overflow');
  }
  let res = 1;
  for (let i = 2; i <= n; i++) {
    res *= i;
  }
  return res;
}

export function normalizeExpressionSymbols(expr: string): string {
  return expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
}

function tokenize(rawExpr: string): Token[] {
  const expr = normalizeExpressionSymbols(rawExpr).trim();
  const rawTokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal (supports scientific notation like 1.5e-4)
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      if (
        i < expr.length &&
        (expr[i] === 'e' || expr[i] === 'E') &&
        i + 1 < expr.length &&
        (/[0-9]/.test(expr[i + 1]) ||
          ((expr[i + 1] === '+' || expr[i + 1] === '-') &&
            i + 2 < expr.length &&
            /[0-9]/.test(expr[i + 2])))
      ) {
        numStr += expr[i++];
        if (expr[i] === '+' || expr[i] === '-') {
          numStr += expr[i++];
        }
        while (i < expr.length && /[0-9]/.test(expr[i])) {
          numStr += expr[i++];
        }
      }
      const value = Number(numStr);
      if (Number.isNaN(value)) {
        throw new Error(`Invalid number "${numStr}"`);
      }
      rawTokens.push({ type: 'number', value });
      continue;
    }

    if (ch === 'π') {
      rawTokens.push({ type: 'const', name: 'pi', value: Math.PI });
      i++;
      continue;
    }

    if (ch === '(') {
      rawTokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      rawTokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (ch === '!' || ch === '%' || ch === '°') {
      rawTokens.push({ type: 'postfix', op: ch });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      rawTokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9]/.test(expr[i])) {
        ident += expr[i++];
      }
      const lower = ident.toLowerCase();
      if (lower === 'pi') {
        rawTokens.push({ type: 'const', name: 'pi', value: Math.PI });
      } else if (lower === 'e') {
        rawTokens.push({ type: 'const', name: 'e', value: Math.E });
      } else if (lower === 'mod') {
        rawTokens.push({ type: 'op', op: 'mod' });
      } else if (FUNCTIONS.has(lower)) {
        rawTokens.push({ type: 'func', name: lower as FuncName });
      } else {
        throw new Error(`Unknown identifier "${ident}"`);
      }
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  // Insert implicit multiplication where appropriate:
  // e.g. 2π, 2(3), (2)(3), 2sin(30), π(2), 5%2 -> wait 50%(2)
  const tokens: Token[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const curr = rawTokens[idx];
    const prev = tokens[tokens.length - 1];
    if (prev) {
      const prevIsValueEnd =
        prev.type === 'number' ||
        prev.type === 'const' ||
        prev.type === 'rparen' ||
        prev.type === 'postfix';
      const currIsValueStart =
        curr.type === 'number' ||
        curr.type === 'const' ||
        curr.type === 'lparen' ||
        curr.type === 'func';

      if (prevIsValueEnd && currIsValueStart) {
        tokens.push({ type: 'op', op: '*' });
      }
    }
    tokens.push(curr);
  }

  return tokens;
}

class Parser {
  private pos = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly angleMode: AngleMode
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  parse(): number {
    if (this.tokens.length === 0) {
      throw new Error('Empty expression');
    }
    const result = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing input');
    }
    if (!Number.isFinite(result)) {
      throw new Error('Result is undefined or infinite');
    }
    return result;
  }

  private parseAddSub(): number {
    let left = this.parseMulDiv();
    while (true) {
      const t = this.peek();
      if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = t.op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): number {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t?.type === 'op' && (t.op === '*' || t.op === '/' || t.op === 'mod')) {
        this.consume();
        const right = this.parseUnary();
        if (t.op === '*') {
          left = left * right;
        } else if (t.op === '/') {
          if (right === 0) throw new Error('Cannot divide by zero');
          left = left / right;
        } else {
          if (right === 0) throw new Error('Cannot divide by zero');
          left = left % right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): number {
    const t = this.peek();
    if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
      this.consume();
      const val = this.parseUnary();
      return t.op === '-' ? -val : val;
    }
    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePostfix();
    const t = this.peek();
    if (t?.type === 'op' && t.op === '^') {
      this.consume();
      // Right-associative exponentiation, unary allowed on exponent
      const exp = this.parseUnary();
      const res = Math.pow(base, exp);
      if (Number.isNaN(res)) {
        throw new Error('Invalid exponentiation');
      }
      return res;
    }
    return base;
  }

  private parsePostfix(): number {
    let val = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t?.type === 'postfix') {
        this.consume();
        if (t.op === '!') {
          val = factorial(val);
        } else if (t.op === '%') {
          val = val / 100;
        } else if (t.op === '°') {
          if (this.angleMode === 'RAD') val = (val * Math.PI) / 180;
          else if (this.angleMode === 'GRAD') val = (val * 200) / 180;
        }
      } else {
        break;
      }
    }
    return val;
  }

  private toRadians(v: number): number {
    if (this.angleMode === 'DEG') return (v * Math.PI) / 180;
    if (this.angleMode === 'GRAD') return (v * Math.PI) / 200;
    return v;
  }

  private fromRadians(v: number): number {
    if (this.angleMode === 'DEG') return (v * 180) / Math.PI;
    if (this.angleMode === 'GRAD') return (v * 200) / Math.PI;
    return v;
  }

  private applyFunction(name: FuncName, arg: number): number {
    switch (name) {
      case 'sin':
        return Math.sin(this.toRadians(arg));
      case 'cos':
        return Math.cos(this.toRadians(arg));
      case 'tan': {
        const rad = this.toRadians(arg);
        if (Math.abs(Math.cos(rad)) < 1e-12) {
          throw new Error('Tangent undefined');
        }
        return Math.tan(rad);
      }
      case 'asin':
        if (arg < -1 || arg > 1) throw new Error('Domain error for asin');
        return this.fromRadians(Math.asin(arg));
      case 'acos':
        if (arg < -1 || arg > 1) throw new Error('Domain error for acos');
        return this.fromRadians(Math.acos(arg));
      case 'atan':
        return this.fromRadians(Math.atan(arg));
      case 'sinh':
        return Math.sinh(arg);
      case 'cosh':
        return Math.cosh(arg);
      case 'tanh':
        return Math.tanh(arg);
      case 'log':
        if (arg <= 0) throw new Error('Logarithm requires positive input');
        return Math.log10(arg);
      case 'ln':
        if (arg <= 0) throw new Error('Natural log requires positive input');
        return Math.log(arg);
      case 'sqrt':
        if (arg < 0) throw new Error('Square root of negative number');
        return Math.sqrt(arg);
      case 'cbrt':
        return Math.cbrt(arg);
      case 'abs':
        return Math.abs(arg);
      case 'exp':
        return Math.exp(arg);
      case 'deg2rad':
        return (arg * Math.PI) / 180;
      case 'rad2deg':
        return (arg * 180) / Math.PI;
      case 'deg2grad':
        return (arg * 200) / 180;
      case 'grad2deg':
        return (arg * 180) / 200;
      case 'rad2grad':
        return (arg * 200) / Math.PI;
      case 'grad2rad':
        return (arg * Math.PI) / 200;
    }
  }

  private parsePrimary(): number {
    const t = this.peek();
    if (!t) {
      throw new Error('Unexpected end of expression');
    }

    if (t.type === 'number' || t.type === 'const') {
      this.consume();
      return t.value;
    }

    if (t.type === 'func') {
      this.consume();
      const next = this.peek();
      let arg: number;
      if (next?.type === 'lparen') {
        this.consume();
        arg = this.parseAddSub();
        const closing = this.peek();
        if (closing?.type !== 'rparen') {
          throw new Error('Missing closing parenthesis');
        }
        this.consume();
        // Handle function followed by postfix? parsePrimary handles postfix outside if needed,
        // so sin(30)! works automatically!
      } else {
        // Allow e.g. sin 30 or √9 without parentheses
        arg = this.parseUnary();
      }
      return this.applyFunction(t.name, arg);
    }

    if (t.type === 'lparen') {
      this.consume();
      const val = this.parseAddSub();
      const closing = this.peek();
      if (closing?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis');
      }
      this.consume();
      return val;
    }

    throw new Error('Unexpected token in expression');
  }
}

export function formatResult(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  // Clean floating point noise like sin(180°) = 1.22e-16 or 0.1 + 0.2 = 0.30000000000000004
  const rounded = Math.abs(num) < 1e-12 ? 0 : Number(num.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-8)) {
    return rounded.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

export type EvalResult =
  | { ok: true; value: number; formatted: string; symbolic?: boolean }
  | { ok: false; error: string };

function splitTopLevelArgs(inner: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  args.push(inner.slice(start).trim());
  return args;
}

function expandNthRoot(expr: string): string {
  let out = expr;
  const marker = 'nthroot(';
  let idx = out.indexOf(marker);
  while (idx !== -1) {
    let depth = 1;
    let i = idx + marker.length;
    while (i < out.length && depth > 0) {
      if (out[i] === '(') depth++;
      else if (out[i] === ')') depth--;
      i++;
    }
    if (depth !== 0) break;
    const inner = out.slice(idx + marker.length, i - 1);
    const args = splitTopLevelArgs(inner);
    if (args.length !== 2 || !args[0] || !args[1]) break;
    const replacement = `((${args[1]})^(1/(${args[0]})))`;
    out = out.slice(0, idx) + replacement + out.slice(i);
    idx = out.indexOf(marker);
  }
  return out;
}

function tryEvaluateCalculus(expr: string, angleMode: AngleMode): EvalResult | null {
  const trimmed = expr.trim();
  const match = /^(diff|d\/dx|int|∫)\(([\s\S]*)\)$/i.exec(trimmed);
  if (!match) return null;

  const op = match[1].toLowerCase();
  const inner = match[2];

  // Verify the outer '(' actually closes at the very end of the string
  let depth = 1;
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '(') depth++;
    else if (inner[i] === ')') depth--;
    if (depth === 0) {
      return null;
    }
  }

  const args = splitTopLevelArgs(inner);
  if (!args[0]) {
    return { ok: false, error: 'Missing expression inside calculus function' };
  }

  try {
    const ast = parseAst(expandNthRoot(args[0]));

    if (op === 'diff' || op === 'd/dx') {
      if (args.length === 1) {
        const deriv = differentiateAst(ast);
        if (!hasAnyVariable(deriv)) {
          const val = evalAst(deriv, 0, angleMode);
          return { ok: true, value: val, formatted: formatResult(val) };
        }
        return { ok: true, value: NaN, formatted: formatAst(deriv), symbolic: true };
      }
      if (args.length === 2) {
        const pointEval = evaluateExpression(args[1], angleMode);
        if (!pointEval.ok || pointEval.symbolic) {
          return { ok: false, error: 'Derivative evaluation point must be a number' };
        }
        const val = derivativeAt(ast, pointEval.value, angleMode);
        return { ok: true, value: val, formatted: formatResult(val) };
      }
      return { ok: false, error: 'diff accepts 1 or 2 arguments: diff(expr) or diff(expr, x0)' };
    }

    // Integration: int(...) or ∫(...)
    if (args.length === 1) {
      const antideriv = integrateAst(ast);
      if (!antideriv) {
        return {
          ok: false,
          error: 'No elementary closed form; provide bounds e.g. int(expr, 0, 1)',
        };
      }
      return {
        ok: true,
        value: NaN,
        formatted: `${formatAst(antideriv)} + C`,
        symbolic: true,
      };
    }

    if (args.length === 3) {
      const aEval = evaluateExpression(args[1], angleMode);
      const bEval = evaluateExpression(args[2], angleMode);
      if (!aEval.ok || aEval.symbolic || !bEval.ok || bEval.symbolic) {
        return { ok: false, error: 'Integration bounds must be numbers' };
      }
      const val = definiteIntegral(ast, aEval.value, bEval.value, angleMode);
      return { ok: true, value: val, formatted: formatResult(val) };
    }

    return { ok: false, error: 'int accepts 1 or 3 arguments: int(expr) or int(expr, a, b)' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid calculus expression',
    };
  }
}

function containsAlgebraicSymbol(expr: string): boolean {
  for (const ch of expr) {
    if (GREEK_VARIABLE_SYMBOLS.has(ch)) return true;
  }
  return /(^|[^a-zA-Z])[xX](?![a-zA-Z])/.test(expr) || /\d[xX](?![a-zA-Z])/.test(expr);
}

function formatDms(degVal: number): string {
  const sign = degVal < 0 ? '-' : '';
  const abs = Math.abs(degVal);
  let d = Math.floor(abs);
  const remMin = (abs - d) * 60;
  let m = Math.floor(remMin);
  let s = Number(((remMin - m) * 60).toFixed(2));
  if (s >= 60) {
    s = 0;
    m += 1;
  }
  if (m >= 60) {
    m = 0;
    d += 1;
  }
  return `${sign}${d}° ${m}' ${s}"`;
}

function expandMultiArgFunctions(expr: string, angleMode: AngleMode): string {
  let out = expandNthRoot(expr);
  const targets = ['deg(', 'atan2(', 'hypot('] as const;

  for (const marker of targets) {
    let idx = out.indexOf(marker);
    while (idx !== -1) {
      // Ensure we don't match deg2rad( or deg2grad(
      if (idx > 0 && /[a-zA-Z0-9_]/.test(out[idx - 1])) {
        idx = out.indexOf(marker, idx + marker.length);
        continue;
      }
      let depth = 1;
      let i = idx + marker.length;
      while (i < out.length && depth > 0) {
        if (out[i] === '(') depth++;
        else if (out[i] === ')') depth--;
        i++;
      }
      if (depth !== 0) break;
      const inner = out.slice(idx + marker.length, i - 1);
      const args = splitTopLevelArgs(inner);

      let replacement: string | null = null;
      if (marker === 'deg(' && (args.length === 2 || args.length === 3)) {
        const d = evaluateExpression(args[0], angleMode);
        const m = evaluateExpression(args[1], angleMode);
        const s = args[2] ? evaluateExpression(args[2], angleMode) : { ok: true as const, value: 0 };
        if (d.ok && m.ok && s.ok) {
          const sign = d.value < 0 ? -1 : 1;
          const dec = sign * (Math.abs(d.value) + m.value / 60 + s.value / 3600);
          replacement = `(${dec})`;
        }
      } else if (marker === 'atan2(' && args.length === 2) {
        const y = evaluateExpression(args[0], angleMode);
        const x = evaluateExpression(args[1], angleMode);
        if (y.ok && x.ok) {
          const rad = Math.atan2(y.value, x.value);
          const ang =
            angleMode === 'DEG' ? (rad * 180) / Math.PI : angleMode === 'GRAD' ? (rad * 200) / Math.PI : rad;
          replacement = `(${ang})`;
        }
      } else if (marker === 'hypot(' && args.length === 2) {
        const x = evaluateExpression(args[0], angleMode);
        const y = evaluateExpression(args[1], angleMode);
        if (x.ok && y.ok) {
          replacement = `(${Math.hypot(x.value, y.value)})`;
        }
      }

      if (!replacement) break;
      out = out.slice(0, idx) + replacement + out.slice(i);
      idx = out.indexOf(marker);
    }
  }
  return out;
}

export function evaluateExpression(
  expr: string,
  angleMode: AngleMode = 'DEG'
): EvalResult {
  const trimmed = expr.trim();
  const dmsMatch = /^dms\(([\s\S]*)\)$/i.exec(trimmed);
  if (dmsMatch) {
    let depth = 1;
    let validOuter = true;
    for (let i = 0; i < dmsMatch[1].length; i++) {
      if (dmsMatch[1][i] === '(') depth++;
      else if (dmsMatch[1][i] === ')') depth--;
      if (depth === 0) {
        validOuter = false;
        break;
      }
    }
    if (validOuter) {
      const innerEval = evaluateExpression(dmsMatch[1], angleMode);
      if (!innerEval.ok) return innerEval;
      return { ok: true, value: innerEval.value, formatted: formatDms(innerEval.value), symbolic: true };
    }
  }

  const calcRes = tryEvaluateCalculus(expr, angleMode);
  if (calcRes) return calcRes;

  const expanded = expandMultiArgFunctions(expr, angleMode);
  if (containsAlgebraicSymbol(expanded)) {
    try {
      const simplified = simplifyAst(parseAst(expanded));
      if (!hasAnyVariable(simplified)) {
        const val = evalAst(simplified, 0, angleMode);
        return { ok: true, value: val, formatted: formatResult(val) };
      }
      return { ok: true, value: NaN, formatted: formatAst(simplified), symbolic: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid algebraic expression',
      };
    }
  }

  try {
    const tokens = tokenize(expanded);
    const parser = new Parser(tokens, angleMode);
    const value = parser.parse();
    return { ok: true, value, formatted: formatResult(value) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid expression',
    };
  }
}
