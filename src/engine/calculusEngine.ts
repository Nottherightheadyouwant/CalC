import type { AngleMode, FuncName } from './mathEngine';
import { GREEK_VARIABLE_SYMBOLS } from './greekAlphabet';

export type AstNode =
  | { type: 'num'; value: number }
  | { type: 'const'; name: 'pi' | 'e' }
  | { type: 'var'; name: string }
  | { type: 'neg'; arg: AstNode }
  | { type: 'bin'; op: '+' | '-' | '*' | '/' | '^'; left: AstNode; right: AstNode }
  | { type: 'call'; fn: FuncName | 'exp'; arg: AstNode };

type AstToken =
  | { type: 'num'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'postfix'; op: '!' | '%' };

const KNOWN_FUNCS = new Set<string>([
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

function normalizeCalcSymbols(expr: string): string {
  return expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
}

function tokenizeAst(rawExpr: string): AstToken[] {
  const expr = normalizeCalcSymbols(rawExpr).trim();
  const rawTokens: AstToken[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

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
      rawTokens.push({ type: 'num', value });
      continue;
    }

    if (ch === 'π') {
      rawTokens.push({ type: 'ident', name: 'pi' });
      i++;
      continue;
    }

    if (GREEK_VARIABLE_SYMBOLS.has(ch)) {
      rawTokens.push({ type: 'ident', name: ch });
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
    if (ch === '!' || ch === '%') {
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
      // Support compact expressions like "2x" or "3sin" already split by digits;
      // also split trailing 'x' if someone typed "sinx" or "ex" -> wait: "exp" is a function, "pi" is const
      if (lower === 'pi' || lower === 'e' || lower === 'x' || lower === 't' || KNOWN_FUNCS.has(lower)) {
        rawTokens.push({ type: 'ident', name: lower });
      } else {
        throw new Error(`Unknown symbol "${ident}"`);
      }
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  // Insert implicit multiplication: e.g. 2x, 3x^2, (x+1)(x-1), 2sin(x), x(x+1)
  const tokens: AstToken[] = [];
  for (const curr of rawTokens) {
    const prev = tokens[tokens.length - 1];
    if (prev) {
      const prevIsValueEnd =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        prev.type === 'postfix' ||
        (prev.type === 'ident' && !KNOWN_FUNCS.has(prev.name));
      const currIsValueStart =
        curr.type === 'num' || curr.type === 'lparen' || curr.type === 'ident';

      if (prevIsValueEnd && currIsValueStart) {
        tokens.push({ type: 'op', op: '*' });
      }
    }
    tokens.push(curr);
  }

  return tokens;
}

class AstParser {
  private pos = 0;

  constructor(private readonly tokens: AstToken[]) {}

  private peek(): AstToken | undefined {
    return this.tokens[this.pos];
  }

  private consume(): AstToken {
    return this.tokens[this.pos++];
  }

  parse(): AstNode {
    if (this.tokens.length === 0) {
      throw new Error('Empty expression');
    }
    const node = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing input');
    }
    return node;
  }

  private parseAddSub(): AstNode {
    let left = this.parseMulDiv();
    while (true) {
      const t = this.peek();
      if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = { type: 'bin', op: t.op, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): AstNode {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t?.type === 'op' && (t.op === '*' || t.op === '/')) {
        this.consume();
        const right = this.parseUnary();
        left = { type: 'bin', op: t.op, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): AstNode {
    const t = this.peek();
    if (t?.type === 'op' && (t.op === '+' || t.op === '-')) {
      this.consume();
      const inner = this.parseUnary();
      return t.op === '-' ? { type: 'neg', arg: inner } : inner;
    }
    return this.parsePower();
  }

  private parsePower(): AstNode {
    const base = this.parsePostfix();
    const t = this.peek();
    if (t?.type === 'op' && t.op === '^') {
      this.consume();
      const exp = this.parseUnary();
      return { type: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  private parsePostfix(): AstNode {
    let node = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t?.type === 'postfix' && t.op === '%') {
        this.consume();
        node = { type: 'bin', op: '/', left: node, right: { type: 'num', value: 100 } };
      } else {
        break;
      }
    }
    return node;
  }

  private parsePrimary(): AstNode {
    const t = this.peek();
    if (!t) {
      throw new Error('Unexpected end of expression');
    }

    if (t.type === 'num') {
      this.consume();
      return { type: 'num', value: t.value };
    }

    if (t.type === 'ident') {
      this.consume();
      if (t.name === 'pi' || t.name === 'e') {
        return { type: 'const', name: t.name };
      }
      if (t.name === 'x' || t.name === 't' || GREEK_VARIABLE_SYMBOLS.has(t.name)) {
        return { type: 'var', name: t.name };
      }
      if (KNOWN_FUNCS.has(t.name)) {
        const next = this.peek();
        let arg: AstNode;
        if (next?.type === 'lparen') {
          this.consume();
          arg = this.parseAddSub();
          if (this.peek()?.type !== 'rparen') {
            throw new Error('Missing closing parenthesis');
          }
          this.consume();
        } else {
          arg = this.parseUnary();
        }
        return { type: 'call', fn: t.name as FuncName | 'exp', arg };
      }
    }

    if (t.type === 'lparen') {
      this.consume();
      const inner = this.parseAddSub();
      if (this.peek()?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis');
      }
      this.consume();
      return inner;
    }

    throw new Error('Unexpected token in calculus expression');
  }
}

export function parseAst(expr: string): AstNode {
  return new AstParser(tokenizeAst(expr)).parse();
}

export function collectVariables(node: AstNode, acc = new Set<string>()): Set<string> {
  switch (node.type) {
    case 'var':
      acc.add(node.name);
      return acc;
    case 'num':
    case 'const':
      return acc;
    case 'neg':
    case 'call':
      return collectVariables(node.arg, acc);
    case 'bin':
      collectVariables(node.left, acc);
      return collectVariables(node.right, acc);
  }
}

export function hasVariable(node: AstNode, varName = 'x'): boolean {
  switch (node.type) {
    case 'var':
      return node.name === varName;
    case 'num':
    case 'const':
      return false;
    case 'neg':
    case 'call':
      return hasVariable(node.arg, varName);
    case 'bin':
      return hasVariable(node.left, varName) || hasVariable(node.right, varName);
  }
}

export function hasAnyVariable(node: AstNode): boolean {
  return collectVariables(node).size > 0;
}

export function hasVariableX(node: AstNode): boolean {
  return hasVariable(node, 'x');
}

export function resolveTargetVar(node: AstNode): string {
  const vars = collectVariables(node);
  if (vars.has('x')) return 'x';
  if (vars.size === 1) return Array.from(vars)[0];
  return 'x';
}

export function evalAst(
  node: AstNode,
  xVal: number,
  angleMode: AngleMode = 'RAD',
  varName = 'x'
): number {
  const toRad = (v: number) =>
    angleMode === 'DEG' ? (v * Math.PI) / 180 : angleMode === 'GRAD' ? (v * Math.PI) / 200 : v;
  const fromRad = (v: number) =>
    angleMode === 'DEG' ? (v * 180) / Math.PI : angleMode === 'GRAD' ? (v * 200) / Math.PI : v;

  switch (node.type) {
    case 'num':
      return node.value;
    case 'const':
      return node.name === 'pi' ? Math.PI : Math.E;
    case 'var':
      if (node.name === varName) return xVal;
      throw new Error(`Cannot numerically evaluate unbound symbol "${node.name}"`);
    case 'neg':
      return -evalAst(node.arg, xVal, angleMode, varName);
    case 'bin': {
      const l = evalAst(node.left, xVal, angleMode, varName);
      const r = evalAst(node.right, xVal, angleMode, varName);
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          return l / r;
        case '^':
          return Math.pow(l, r);
      }
    }
    case 'call': {
      const a = evalAst(node.arg, xVal, angleMode, varName);
      switch (node.fn) {
        case 'sin':
          return Math.sin(toRad(a));
        case 'cos':
          return Math.cos(toRad(a));
        case 'tan':
          return Math.tan(toRad(a));
        case 'asin':
          return fromRad(Math.asin(a));
        case 'acos':
          return fromRad(Math.acos(a));
        case 'atan':
          return fromRad(Math.atan(a));
        case 'sinh':
          return Math.sinh(a);
        case 'cosh':
          return Math.cosh(a);
        case 'tanh':
          return Math.tanh(a);
        case 'log':
          return Math.log10(a);
        case 'ln':
          return Math.log(a);
        case 'exp':
          return Math.exp(a);
        case 'sqrt':
          return Math.sqrt(a);
        case 'cbrt':
          return Math.cbrt(a);
        case 'abs':
          return Math.abs(a);
        case 'deg2rad':
          return (a * Math.PI) / 180;
        case 'rad2deg':
          return (a * 180) / Math.PI;
        case 'deg2grad':
          return (a * 200) / 180;
        case 'grad2deg':
          return (a * 180) / 200;
        case 'rad2grad':
          return (a * 200) / Math.PI;
        case 'grad2rad':
          return (a * Math.PI) / 200;
      }
    }
  }
}

const NUM = (value: number): AstNode => ({ type: 'num', value });
const BIN = (op: '+' | '-' | '*' | '/' | '^', left: AstNode, right: AstNode): AstNode => ({
  type: 'bin',
  op,
  left,
  right,
});
const NEG = (arg: AstNode): AstNode => ({ type: 'neg', arg });
const CALL = (fn: FuncName | 'exp', arg: AstNode): AstNode => ({ type: 'call', fn, arg });

function isZero(n: AstNode): boolean {
  return n.type === 'num' && Math.abs(n.value) < 1e-12;
}

function isOne(n: AstNode): boolean {
  return n.type === 'num' && Math.abs(n.value - 1) < 1e-12;
}

function isMinusOne(n: AstNode): boolean {
  return n.type === 'num' && Math.abs(n.value + 1) < 1e-12;
}

function cleanNum(n: number): number {
  if (Math.abs(n) < 1e-12) return 0;
  return Number(n.toPrecision(12));
}

function astEquals(a: AstNode, b: AstNode): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'num':
      return Math.abs(a.value - (b as { type: 'num'; value: number }).value) < 1e-12;
    case 'const':
      return a.name === (b as { type: 'const'; name: 'pi' | 'e' }).name;
    case 'var':
      return a.name === (b as { type: 'var'; name: string }).name;
    case 'neg':
      return astEquals(a.arg, (b as { type: 'neg'; arg: AstNode }).arg);
    case 'call': {
      const bc = b as { type: 'call'; fn: string; arg: AstNode };
      return a.fn === bc.fn && astEquals(a.arg, bc.arg);
    }
    case 'bin': {
      const bb = b as { type: 'bin'; op: string; left: AstNode; right: AstNode };
      return a.op === bb.op && astEquals(a.left, bb.left) && astEquals(a.right, bb.right);
    }
  }
}

function splitCoeffAndBase(node: AstNode): { coeff: number; base: AstNode | null } {
  if (node.type === 'num') return { coeff: node.value, base: null };
  if (node.type === 'neg') {
    const inner = splitCoeffAndBase(node.arg);
    return { coeff: -inner.coeff, base: inner.base };
  }
  if (node.type === 'bin' && node.op === '*' && node.left.type === 'num') {
    return { coeff: node.left.value, base: node.right };
  }
  return { coeff: 1, base: node };
}

function flattenAdditive(node: AstNode, sign: number, out: Array<{ coeff: number; base: AstNode | null }>): void {
  if (node.type === 'bin' && (node.op === '+' || node.op === '-')) {
    flattenAdditive(node.left, sign, out);
    flattenAdditive(node.right, node.op === '+' ? sign : -sign, out);
    return;
  }
  if (node.type === 'neg') {
    flattenAdditive(node.arg, -sign, out);
    return;
  }
  const { coeff, base } = splitCoeffAndBase(node);
  out.push({ coeff: cleanNum(sign * coeff), base });
}

function rebuildAdditive(terms: Array<{ coeff: number; base: AstNode | null }>): AstNode {
  const combined: Array<{ coeff: number; base: AstNode | null }> = [];
  for (const t of terms) {
    if (Math.abs(t.coeff) < 1e-12) continue;
    const existing = combined.find((c) =>
      c.base === null && t.base === null
        ? true
        : c.base !== null && t.base !== null && astEquals(c.base, t.base)
    );
    if (existing) {
      existing.coeff = cleanNum(existing.coeff + t.coeff);
    } else {
      combined.push({ coeff: t.coeff, base: t.base });
    }
  }

  const nonZero = combined.filter((t) => Math.abs(t.coeff) >= 1e-12);
  if (nonZero.length === 0) return NUM(0);

  const termToAst = (coeff: number, base: AstNode | null): AstNode => {
    if (!base) return NUM(coeff);
    if (Math.abs(coeff - 1) < 1e-12) return base;
    if (Math.abs(coeff + 1) < 1e-12) return NEG(base);
    return BIN('*', NUM(coeff), base);
  };

  let acc = termToAst(nonZero[0].coeff, nonZero[0].base);
  for (let i = 1; i < nonZero.length; i++) {
    const { coeff, base } = nonZero[i];
    if (coeff < 0) {
      acc = BIN('-', acc, termToAst(-coeff, base));
    } else {
      acc = BIN('+', acc, termToAst(coeff, base));
    }
  }
  return acc;
}

export function simplifyAst(node: AstNode): AstNode {
  const simplified = simplifyNode(node);
  if (simplified.type === 'bin' && (simplified.op === '+' || simplified.op === '-')) {
    const terms: Array<{ coeff: number; base: AstNode | null }> = [];
    flattenAdditive(simplified, 1, terms);
    return rebuildAdditive(terms);
  }
  return simplified;
}

function simplifyNode(node: AstNode): AstNode {
  switch (node.type) {
    case 'num':
      return NUM(cleanNum(node.value));
    case 'const':
    case 'var':
      return node;
    case 'neg': {
      const arg = simplifyNode(node.arg);
      if (arg.type === 'num') return NUM(cleanNum(-arg.value));
      if (arg.type === 'neg') return arg.arg;
      if (arg.type === 'bin' && arg.op === '*' && arg.left.type === 'num') {
        return simplifyNode(BIN('*', NUM(-arg.left.value), arg.right));
      }
      return NEG(arg);
    }
    case 'call': {
      const arg = simplifyNode(node.arg);
      if (node.fn === 'exp') {
        return simplifyNode(BIN('^', { type: 'const', name: 'e' }, arg));
      }
      if (node.fn === 'ln' && arg.type === 'const' && arg.name === 'e') {
        return NUM(1);
      }
      if (node.fn === 'ln' && isOne(arg)) {
        return NUM(0);
      }
      if (arg.type === 'num') {
        const v = evalAst(CALL(node.fn, arg), 0, 'RAD');
        if (Number.isFinite(v) && Math.abs(v - Math.round(v * 1e6) / 1e6) < 1e-10) {
          return NUM(cleanNum(v));
        }
      }
      return CALL(node.fn, arg);
    }
    case 'bin': {
      const left = simplifyNode(node.left);
      const right = simplifyNode(node.right);

      if (left.type === 'num' && right.type === 'num') {
        switch (node.op) {
          case '+':
            return NUM(cleanNum(left.value + right.value));
          case '-':
            return NUM(cleanNum(left.value - right.value));
          case '*':
            return NUM(cleanNum(left.value * right.value));
          case '/':
            if (right.value !== 0) {
              const q = left.value / right.value;
              if (Number.isInteger(q) || Math.abs(q * 10000 - Math.round(q * 10000)) < 1e-9) {
                return NUM(cleanNum(q));
              }
            }
            break;
          case '^': {
            const p = Math.pow(left.value, right.value);
            if (Number.isFinite(p) && (Number.isInteger(p) || Math.abs(p * 10000 - Math.round(p * 10000)) < 1e-9)) {
              return NUM(cleanNum(p));
            }
            break;
          }
        }
      }

      if (node.op === '+') {
        if (isZero(left)) return right;
        if (isZero(right)) return left;
        if (right.type === 'neg') return simplifyAst(BIN('-', left, right.arg));
        if (right.type === 'num' && right.value < 0) return simplifyAst(BIN('-', left, NUM(-right.value)));
        if (right.type === 'bin' && right.op === '*' && right.left.type === 'num' && right.left.value < 0) {
          return simplifyAst(BIN('-', left, BIN('*', NUM(-right.left.value), right.right)));
        }
      }

      if (node.op === '-') {
        if (isZero(right)) return left;
        if (isZero(left)) return simplifyAst(NEG(right));
        if (right.type === 'neg') return simplifyAst(BIN('+', left, right.arg));
        if (right.type === 'num' && right.value < 0) return simplifyAst(BIN('+', left, NUM(-right.value)));
        if (astEquals(left, right)) return NUM(0);
      }

      if (node.op === '*') {
        if (isZero(left) || isZero(right)) return NUM(0);
        if (isOne(left)) return right;
        if (isOne(right)) return left;
        if (isMinusOne(left)) return simplifyAst(NEG(right));
        if (isMinusOne(right)) return simplifyAst(NEG(left));
        // Put constant coefficient on left: (u * c) -> c * u
        if (right.type === 'num' && left.type !== 'num') {
          return simplifyAst(BIN('*', right, left));
        }
        // Combine c1 * (c2 * u) -> (c1*c2) * u
        if (left.type === 'num' && right.type === 'bin' && right.op === '*' && right.left.type === 'num') {
          return simplifyAst(BIN('*', NUM(left.value * right.left.value), right.right));
        }
        // Combine (c1 * u) * c2 -> (c1*c2) * u
        if (right.type === 'num' && left.type === 'bin' && left.op === '*' && left.left.type === 'num') {
          return simplifyAst(BIN('*', NUM(left.left.value * right.value), left.right));
        }
        // (a / b) * c or c * (a / b) where a is 1 -> c * a / b
        if (left.type === 'num' && right.type === 'bin' && right.op === '/' && isOne(right.left)) {
          return simplifyAst(BIN('/', left, right.right));
        }
        // c1 * (u / c2) -> (c1 / c2) * u
        if (left.type === 'num' && right.type === 'bin' && right.op === '/' && right.right.type === 'num' && right.right.value !== 0) {
          return simplifyAst(BIN('*', simplifyAst(BIN('/', left, right.right)), right.left));
        }
        // (u / c2) * c1 -> (c1 / c2) * u
        if (right.type === 'num' && left.type === 'bin' && left.op === '/' && left.right.type === 'num' && left.right.value !== 0) {
          return simplifyAst(BIN('*', simplifyAst(BIN('/', right, left.right)), left.left));
        }
        // (c1 * u) * (c2 * v) -> (c1*c2) * (u * v)
        if (
          left.type === 'bin' &&
          left.op === '*' &&
          left.left.type === 'num' &&
          right.type === 'bin' &&
          right.op === '*' &&
          right.left.type === 'num'
        ) {
          return simplifyNode(
            BIN('*', NUM(cleanNum(left.left.value * right.left.value)), simplifyNode(BIN('*', left.right, right.right)))
          );
        }
        // u * (c * v) -> c * (u * v)
        if (left.type !== 'num' && right.type === 'bin' && right.op === '*' && right.left.type === 'num') {
          return simplifyNode(BIN('*', right.left, simplifyNode(BIN('*', left, right.right))));
        }
        // x * x -> x^2
        if (astEquals(left, right)) {
          return simplifyNode(BIN('^', left, NUM(2)));
        }
        // u * u^k -> u^(k+1)
        if (right.type === 'bin' && right.op === '^' && astEquals(left, right.left) && right.right.type === 'num') {
          return simplifyNode(BIN('^', left, NUM(cleanNum(right.right.value + 1))));
        }
        if (left.type === 'bin' && left.op === '^' && astEquals(left.left, right) && left.right.type === 'num') {
          return simplifyNode(BIN('^', right, NUM(cleanNum(left.right.value + 1))));
        }
      }

      if (node.op === '/') {
        if (isZero(left)) return NUM(0);
        if (isOne(right)) return left;
        if (isMinusOne(right)) return simplifyAst(NEG(left));
        if (astEquals(left, right)) return NUM(1);
        // (c * u) / c -> u
        if (left.type === 'bin' && left.op === '*' && left.left.type === 'num' && right.type === 'num') {
          if (left.left.value % right.value === 0) {
            return simplifyAst(BIN('*', NUM(left.left.value / right.value), left.right));
          }
        }
      }

      if (node.op === '^') {
        if (isZero(right)) return NUM(1);
        if (isOne(right)) return left;
        if (isZero(left)) return NUM(0);
        if (isOne(left)) return NUM(1);
        if (left.type === 'bin' && left.op === '^' && left.right.type === 'num' && right.type === 'num') {
          return simplifyAst(BIN('^', left.left, NUM(left.right.value * right.value)));
        }
      }

      return BIN(node.op, left, right);
    }
  }
}

export function formatAst(node: AstNode): string {
  const s = simplifyAst(node);
  return formatSimplified(s, 0);
}

function precedence(node: AstNode): number {
  switch (node.type) {
    case 'num':
    case 'const':
    case 'var':
    case 'call':
      return 4;
    case 'neg':
      return 2.5;
    case 'bin':
      if (node.op === '+' || node.op === '-') return 1;
      if (node.op === '*' || node.op === '/') return 2;
      return 3;
  }
}

function formatSimplified(node: AstNode, parentPrec: number): string {
  switch (node.type) {
    case 'num': {
      const v = cleanNum(node.value);
      return v < 0 && parentPrec > 0 ? `(${v})` : String(v);
    }
    case 'const':
      return node.name === 'pi' ? 'π' : 'e';
    case 'var':
      return node.name;
    case 'neg': {
      const inner = formatSimplified(node.arg, 3);
      const out = `-${inner}`;
      return parentPrec > 2.5 ? `(${out})` : out;
    }
    case 'call': {
      const fnName = node.fn === 'sqrt' ? '√' : node.fn === 'cbrt' ? '∛' : node.fn;
      return `${fnName}(${formatSimplified(node.arg, 0)})`;
    }
    case 'bin': {
      const myPrec = precedence(node);
      if (node.op === '+') {
        const out = `${formatSimplified(node.left, 1)} + ${formatSimplified(node.right, 1)}`;
        return parentPrec > myPrec ? `(${out})` : out;
      }
      if (node.op === '-') {
        const out = `${formatSimplified(node.left, 1)} - ${formatSimplified(node.right, 1.5)}`;
        return parentPrec > myPrec ? `(${out})` : out;
      }
      if (node.op === '*') {
        // Pretty implicit multiplication: 3x, 2α, 2sin(θ), 4(x + 1), αx
        const rightNeedsImplicit =
          node.right.type === 'var' ||
          node.right.type === 'const' ||
          node.right.type === 'call' ||
          (node.right.type === 'bin' && node.right.op === '*' && (node.right.left.type === 'var' || node.right.left.type === 'const')) ||
          (node.right.type === 'bin' && node.right.op === '^' && (node.right.left.type === 'var' || node.right.left.type === 'const'));

        let out: string;
        if (
          (node.left.type === 'num' || node.left.type === 'var' || (node.left.type === 'bin' && node.left.op === '*' && node.left.left.type === 'num' && node.left.right.type === 'var')) &&
          rightNeedsImplicit
        ) {
          out = `${formatSimplified(node.left, 2)}${formatSimplified(node.right, 2)}`;
        } else if (node.left.type === 'num' && node.right.type === 'bin' && (node.right.op === '+' || node.right.op === '-')) {
          out = `${formatSimplified(node.left, 2)}(${formatSimplified(node.right, 0)})`;
        } else {
          out = `${formatSimplified(node.left, 2)} × ${formatSimplified(node.right, 2)}`;
        }
        return parentPrec > myPrec ? `(${out})` : out;
      }
      if (node.op === '/') {
        const out = `${formatSimplified(node.left, 2)}/${formatSimplified(node.right, 2.5)}`;
        return parentPrec > myPrec ? `(${out})` : out;
      }
      // '^'
      const baseStr = formatSimplified(node.left, 3.5);
      const expStr =
        node.right.type === 'num' || node.right.type === 'var' || node.right.type === 'const'
          ? formatSimplified(node.right, 3)
          : `(${formatSimplified(node.right, 0)})`;
      const out = `${baseStr}^${expStr}`;
      return parentPrec > myPrec ? `(${out})` : out;
    }
  }
}

export function differentiateAst(node: AstNode, targetVar?: string): AstNode {
  const s = simplifyAst(node);
  const v = targetVar ?? resolveTargetVar(s);
  return simplifyAst(diffRaw(s, v));
}

function diffRaw(node: AstNode, v: string): AstNode {
  switch (node.type) {
    case 'num':
    case 'const':
      return NUM(0);
    case 'var':
      return NUM(node.name === v ? 1 : 0);
    case 'neg':
      return NEG(diffRaw(node.arg, v));
    case 'bin': {
      const { op, left, right } = node;
      if (op === '+' || op === '-') {
        return BIN(op, diffRaw(left, v), diffRaw(right, v));
      }
      if (op === '*') {
        if (!hasVariable(left, v)) return BIN('*', left, diffRaw(right, v));
        if (!hasVariable(right, v)) return BIN('*', diffRaw(left, v), right);
        return BIN('+', BIN('*', diffRaw(left, v), right), BIN('*', left, diffRaw(right, v)));
      }
      if (op === '/') {
        if (!hasVariable(right, v)) return BIN('/', diffRaw(left, v), right);
        return BIN(
          '/',
          BIN('-', BIN('*', diffRaw(left, v), right), BIN('*', left, diffRaw(right, v))),
          BIN('^', right, NUM(2))
        );
      }
      // Power rule: f(v)^g(v)
      const fHasV = hasVariable(left, v);
      const gHasV = hasVariable(right, v);
      if (!fHasV && !gHasV) return NUM(0);
      if (fHasV && !gHasV) {
        return BIN(
          '*',
          BIN('*', right, BIN('^', left, BIN('-', right, NUM(1)))),
          diffRaw(left, v)
        );
      }
      if (!fHasV && gHasV) {
        return BIN('*', BIN('*', node, CALL('ln', left)), diffRaw(right, v));
      }
      return BIN(
        '*',
        node,
        BIN(
          '+',
          BIN('*', diffRaw(right, v), CALL('ln', left)),
          BIN('/', BIN('*', right, diffRaw(left, v)), left)
        )
      );
    }
    case 'call': {
      const u = node.arg;
      const du = diffRaw(u, v);
      switch (node.fn) {
        case 'sin':
          return BIN('*', CALL('cos', u), du);
        case 'cos':
          return BIN('*', NEG(CALL('sin', u)), du);
        case 'tan':
          return BIN('/', du, BIN('^', CALL('cos', u), NUM(2)));
        case 'asin':
          return BIN('/', du, CALL('sqrt', BIN('-', NUM(1), BIN('^', u, NUM(2)))));
        case 'acos':
          return NEG(BIN('/', du, CALL('sqrt', BIN('-', NUM(1), BIN('^', u, NUM(2))))));
        case 'atan':
          return BIN('/', du, BIN('+', NUM(1), BIN('^', u, NUM(2))));
        case 'sinh':
          return BIN('*', CALL('cosh', u), du);
        case 'cosh':
          return BIN('*', CALL('sinh', u), du);
        case 'tanh':
          return BIN('/', du, BIN('^', CALL('cosh', u), NUM(2)));
        case 'ln':
          return BIN('/', du, u);
        case 'log':
          return BIN('/', du, BIN('*', u, CALL('ln', NUM(10))));
        case 'exp':
          return BIN('*', CALL('exp', u), du);
        case 'sqrt':
          return BIN('/', du, BIN('*', NUM(2), CALL('sqrt', u)));
        case 'cbrt':
          return BIN('/', du, BIN('*', NUM(3), BIN('^', CALL('cbrt', u), NUM(2))));
        case 'abs':
          return BIN('*', BIN('/', u, CALL('abs', u)), du);
        case 'deg2rad':
          return BIN('*', BIN('/', { type: 'const', name: 'pi' }, NUM(180)), du);
        case 'rad2deg':
          return BIN('*', BIN('/', NUM(180), { type: 'const', name: 'pi' }), du);
        case 'deg2grad':
          return BIN('*', BIN('/', NUM(200), NUM(180)), du);
        case 'grad2deg':
          return BIN('*', BIN('/', NUM(180), NUM(200)), du);
        case 'rad2grad':
          return BIN('*', BIN('/', NUM(200), { type: 'const', name: 'pi' }), du);
        case 'grad2rad':
          return BIN('*', BIN('/', { type: 'const', name: 'pi' }, NUM(200)), du);
      }
    }
  }
}

/**
 * Extracts linear form a*v + b if node is linear in v, otherwise returns null.
 */
function extractLinear(node: AstNode, v: string): { a: number; b: number } | null {
  const s = simplifyAst(node);
  if (!hasAnyVariable(s)) {
    const val = evalAst(s, 0, 'RAD', v);
    return Number.isFinite(val) ? { a: 0, b: val } : null;
  }
  if (!hasVariable(s, v)) return null;
  if (s.type === 'var') return s.name === v ? { a: 1, b: 0 } : null;
  if (s.type === 'neg') {
    const inner = extractLinear(s.arg, v);
    return inner ? { a: -inner.a, b: -inner.b } : null;
  }
  if (s.type === 'bin') {
    if (s.op === '+' || s.op === '-') {
      const l = extractLinear(s.left, v);
      const r = extractLinear(s.right, v);
      if (!l || !r) return null;
      return s.op === '+' ? { a: l.a + r.a, b: l.b + r.b } : { a: l.a - r.a, b: l.b - r.b };
    }
    if (s.op === '*' && !hasAnyVariable(s.left)) {
      const c = evalAst(s.left, 0, 'RAD', v);
      const r = extractLinear(s.right, v);
      return Number.isFinite(c) && r ? { a: c * r.a, b: c * r.b } : null;
    }
    if (s.op === '*' && !hasAnyVariable(s.right)) {
      const c = evalAst(s.right, 0, 'RAD', v);
      const l = extractLinear(s.left, v);
      return Number.isFinite(c) && l ? { a: c * l.a, b: c * l.b } : null;
    }
    if (s.op === '/' && !hasAnyVariable(s.right)) {
      const c = evalAst(s.right, 0, 'RAD', v);
      const l = extractLinear(s.left, v);
      return Number.isFinite(c) && c !== 0 && l ? { a: l.a / c, b: l.b / c } : null;
    }
  }
  return null;
}

/**
 * Expands simple products/powers of polynomials so e.g. (x + 1)^2 or x*(x^2 + 1) integrates cleanly.
 */
function expandSimple(node: AstNode): AstNode {
  const s = simplifyAst(node);
  if (s.type === 'bin' && s.op === '*') {
    const l = expandSimple(s.left);
    const r = expandSimple(s.right);
    if (l.type === 'bin' && (l.op === '+' || l.op === '-')) {
      return simplifyAst(BIN(l.op, expandSimple(BIN('*', l.left, r)), expandSimple(BIN('*', l.right, r))));
    }
    if (r.type === 'bin' && (r.op === '+' || r.op === '-')) {
      return simplifyAst(BIN(r.op, expandSimple(BIN('*', l, r.left)), expandSimple(BIN('*', l, r.right))));
    }
    return simplifyAst(BIN('*', l, r));
  }
  if (s.type === 'bin' && s.op === '^' && s.right.type === 'num' && Number.isInteger(s.right.value) && s.right.value >= 2 && s.right.value <= 6) {
    if (s.left.type === 'bin' && (s.left.op === '+' || s.left.op === '-')) {
      let acc: AstNode = s.left;
      for (let k = 1; k < s.right.value; k++) {
        acc = expandSimple(BIN('*', acc, s.left));
      }
      return acc;
    }
  }
  return s;
}

export function integrateAst(node: AstNode, targetVar?: string): AstNode | null {
  const expanded = expandSimple(node);
  const v = targetVar ?? resolveTargetVar(expanded);
  const res = integrateRaw(expanded, v);
  return res ? simplifyAst(res) : null;
}

function integrateRaw(node: AstNode, v: string): AstNode | null {
  if (!hasVariable(node, v)) {
    return BIN('*', node, { type: 'var', name: v });
  }

  if (node.type === 'var') {
    return BIN('/', BIN('^', { type: 'var', name: v }, NUM(2)), NUM(2));
  }

  if (node.type === 'neg') {
    const inner = integrateRaw(node.arg, v);
    return inner ? NEG(inner) : null;
  }

  if (node.type === 'bin') {
    const { op, left, right } = node;

    if (op === '+' || op === '-') {
      const li = integrateRaw(left, v);
      const ri = integrateRaw(right, v);
      if (!li || !ri) return null;
      return BIN(op, li, ri);
    }

    if (op === '*') {
      if (!hasVariable(left, v)) {
        const ri = integrateRaw(right, v);
        return ri ? BIN('*', left, ri) : null;
      }
      if (!hasVariable(right, v)) {
        const li = integrateRaw(left, v);
        return li ? BIN('*', li, right) : null;
      }
      const powL = asPowerOfVar(left, v);
      const powR = asPowerOfVar(right, v);
      if (powL !== null && powR !== null) {
        return integrateRaw(BIN('^', { type: 'var', name: v }, NUM(powL + powR)), v);
      }
      return null;
    }

    if (op === '/') {
      if (!hasVariable(right, v)) {
        const li = integrateRaw(left, v);
        return li ? BIN('/', li, right) : null;
      }
      if (!hasVariable(left, v)) {
        const lin = extractLinear(right, v);
        if (lin && lin.a !== 0) {
          return BIN('/', BIN('*', left, CALL('ln', CALL('abs', right))), NUM(lin.a));
        }
        const powR = asPowerOfVar(right, v);
        if (powR !== null) {
          return integrateRaw(BIN('*', left, BIN('^', { type: 'var', name: v }, NUM(-powR))), v);
        }
        if (
          right.type === 'bin' &&
          right.op === '^' &&
          isTwo(right.right) &&
          right.left.type === 'call' &&
          right.left.fn === 'cos' &&
          right.left.arg.type === 'var' &&
          right.left.arg.name === v
        ) {
          return BIN('*', left, CALL('tan', { type: 'var', name: v }));
        }
        if (
          right.type === 'bin' &&
          right.op === '+' &&
          isOne(right.left) &&
          right.right.type === 'bin' &&
          right.right.op === '^' &&
          right.right.left.type === 'var' &&
          right.right.left.name === v &&
          isTwo(right.right.right)
        ) {
          return BIN('*', left, CALL('atan', { type: 'var', name: v }));
        }
      }
      return null;
    }

    if (op === '^') {
      if (!hasAnyVariable(right)) {
        const nVal = evalAst(right, 0, 'RAD', v);
        const lin = extractLinear(left, v);
        if (lin && lin.a !== 0 && Number.isFinite(nVal)) {
          if (Math.abs(nVal + 1) < 1e-12) {
            return BIN('/', CALL('ln', CALL('abs', left)), NUM(lin.a));
          }
          const newExp = cleanNum(nVal + 1);
          return BIN('/', BIN('^', left, NUM(newExp)), NUM(cleanNum(lin.a * newExp)));
        }
      }
      if (!hasAnyVariable(left)) {
        const lin = extractLinear(right, v);
        if (lin && lin.a !== 0) {
          if (left.type === 'const' && left.name === 'e') {
            return BIN('/', node, NUM(lin.a));
          }
          return BIN('/', node, BIN('*', NUM(lin.a), CALL('ln', left)));
        }
      }
      return null;
    }
  }

  if (node.type === 'call') {
    if (node.fn === 'sqrt') {
      return integrateRaw(BIN('^', node.arg, NUM(0.5)), v);
    }
    if (node.fn === 'cbrt') {
      return integrateRaw(BIN('^', node.arg, BIN('/', NUM(1), NUM(3))), v);
    }
    if (node.fn === 'exp') {
      return integrateRaw(BIN('^', { type: 'const', name: 'e' }, node.arg), v);
    }

    const lin = extractLinear(node.arg, v);
    if (!lin || lin.a === 0) return null;

    switch (node.fn) {
      case 'sin':
        return BIN('/', NEG(CALL('cos', node.arg)), NUM(lin.a));
      case 'cos':
        return BIN('/', CALL('sin', node.arg), NUM(lin.a));
      case 'sinh':
        return BIN('/', CALL('cosh', node.arg), NUM(lin.a));
      case 'cosh':
        return BIN('/', CALL('sinh', node.arg), NUM(lin.a));
      case 'tan':
        return BIN('/', NEG(CALL('ln', CALL('abs', CALL('cos', node.arg)))), NUM(lin.a));
      case 'ln':
        if (node.arg.type === 'var' && node.arg.name === v) {
          return BIN('-', BIN('*', { type: 'var', name: v }, CALL('ln', { type: 'var', name: v })), { type: 'var', name: v });
        }
        return null;
      default:
        return null;
    }
  }

  return null;
}

function isTwo(n: AstNode): boolean {
  return n.type === 'num' && Math.abs(n.value - 2) < 1e-12;
}

function asPowerOfVar(node: AstNode, v: string): number | null {
  if (node.type === 'var' && node.name === v) return 1;
  if (node.type === 'bin' && node.op === '^' && node.left.type === 'var' && node.left.name === v && !hasAnyVariable(node.right)) {
    const val = evalAst(node.right, 0, 'RAD', v);
    return Number.isFinite(val) ? val : null;
  }
  return null;
}

function simpson(fn: (x: number) => number, a: number, b: number): number {
  const m = (a + b) / 2;
  return ((b - a) / 6) * (fn(a) + 4 * fn(m) + fn(b));
}

function adaptiveSimpson(
  fn: (x: number) => number,
  a: number,
  b: number,
  eps: number,
  whole: number,
  depth: number
): number {
  const m = (a + b) / 2;
  const left = simpson(fn, a, m);
  const right = simpson(fn, m, b);
  const delta = left + right - whole;
  if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
    return left + right + delta / 15;
  }
  return (
    adaptiveSimpson(fn, a, m, eps / 2, left, depth - 1) +
    adaptiveSimpson(fn, m, b, eps / 2, right, depth - 1)
  );
}

export function definiteIntegral(
  node: AstNode,
  a: number,
  b: number,
  angleMode: AngleMode = 'RAD',
  targetVar?: string
): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new Error('Integration bounds must be finite');
  }
  if (Math.abs(a - b) < 1e-15) return 0;

  const v = targetVar ?? resolveTargetVar(node);
  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  const f = (x: number): number => {
    const val = evalAst(node, x, angleMode, v);
    if (!Number.isFinite(val)) {
      throw new Error('Integrand undefined on integration interval');
    }
    return val;
  };

  // Subdivide into 12 initial panels so oscillatory/sharp functions integrate cleanly
  const panels = 12;
  const step = (hi - lo) / panels;
  let total = 0;
  for (let i = 0; i < panels; i++) {
    const x0 = lo + i * step;
    const x1 = i === panels - 1 ? hi : x0 + step;
    const whole = simpson(f, x0, x1);
    total += adaptiveSimpson(f, x0, x1, 1e-10 / panels, whole, 14);
  }

  return cleanNum(sign * total);
}

export function derivativeAt(
  node: AstNode,
  x0: number,
  angleMode: AngleMode = 'RAD',
  targetVar?: string
): number {
  if (!Number.isFinite(x0)) {
    throw new Error('Evaluation point must be finite');
  }

  const v = targetVar ?? resolveTargetVar(node);

  // In RAD mode, symbolic derivative is exact
  if (angleMode === 'RAD') {
    try {
      const sym = differentiateAst(node, v);
      const val = evalAst(sym, x0, 'RAD', v);
      if (Number.isFinite(val)) {
        return cleanNum(val);
      }
    } catch {
      // Fallback to numerical differentiation
    }
  }

  // High-accuracy 5-point central finite difference stencil (handles DEG trig naturally too)
  const h = Math.max(1e-5, Math.abs(x0) * 1e-5);
  const f = (x: number) => evalAst(node, x, angleMode, v);
  const val = (-f(x0 + 2 * h) + 8 * f(x0 + h) - 8 * f(x0 - h) + f(x0 - 2 * h)) / (12 * h);
  if (!Number.isFinite(val)) {
    throw new Error('Derivative undefined at this point');
  }
  return cleanNum(val);
}
