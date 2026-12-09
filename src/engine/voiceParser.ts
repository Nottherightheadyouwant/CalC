import {
  GREEK_ALPHABET,
  GREEK_VARIABLE_SYMBOLS,
  GREEK_VOICE_MAP,
  MATH_UPPERCASE_GREEK,
} from './greekAlphabet';

export type CalculatorMode = 'normal' | 'scientific';

export type TokenCategory =
  | 'number'
  | 'operator'
  | 'function'
  | 'constant'
  | 'grouping'
  | 'command'
  | 'ignored';

export interface TokenAnalysis {
  raw: string;
  accepted: boolean;
  category: TokenCategory;
  mappedTo?: string;
}

export type VoiceCommand =
  | 'clear'
  | 'backspace'
  | 'equals'
  | 'mode_normal'
  | 'mode_scientific'
  | 'deg'
  | 'rad'
  | 'grad';

export interface GraphVoiceAction {
  action: 'plot_cartesian' | 'plot_polar' | 'show_tangent' | 'shade_integral' | 'open_graph' | 'clear_graph';
  expression?: string;
  point?: string;
  from?: string;
  to?: string;
}

export interface VoiceParseResult {
  rawTranscript: string;
  analysis: TokenAnalysis[];
  acceptedTokens: string[];
  ignoredWords: string[];
  expression: string;
  command: VoiceCommand | null;
  graphAction: GraphVoiceAction | null;
  requiresScientific: boolean;
  hasValidInput: boolean;
  startsWithBinaryOp: boolean;
}

const ONES: Record<string, number> = {
  zero: 0,
  naught: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALES: Record<string, number> = {
  hundred: 100,
  thousand: 1_000,
  million: 1_000_000,
  billion: 1_000_000_000,
};

function isNumberWord(w: string): boolean {
  return w in ONES || w in TEENS || w in TENS || w in SCALES || /^\d+(\.\d+)?$/.test(w) || /^\.\d+$/.test(w);
}

interface RawPiece {
  raw: string;
  lower: string;
}

function tokenizeTranscript(transcript: string): RawPiece[] {
  // Remove commas inside numbers like 1,000 or 12,345.67
  const withoutCommas = transcript.replace(/(\d),(?=\d{3}\b)/g, '$1');

  // Separate attached math symbols while keeping decimal numbers intact
  const spaced = withoutCommas
    .replace(/([+\-−*/×÷^()%!√∛∫,°])/g, ' $1 ')
    .replace(/([α-ωΑ-Ω])/g, ' $1 ')
    // Separate attached 'x' in "5x3" or "3x"
    .replace(/(\d)([xX])(\d)/g, '$1 $2 $3')
    .replace(/(\d)([xX])\b/g, '$1 $2')
    // Strip trailing sentence punctuation
    .replace(/[?;:]+/g, ' ')
    .replace(/\.(?!\d)/g, ' ');

  const parts = spaced
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return parts.map((raw) => ({
    raw,
    lower: raw.toLowerCase(),
  }));
}

type InternalItem =
  | { kind: 'number'; value: string; rawTokens: string[] }
  | { kind: 'const'; value: string; scientific: boolean; rawTokens: string[] }
  | { kind: 'var'; value: string; scientific: true; rawTokens: string[] }
  | { kind: 'op'; value: string; scientific?: boolean; rawTokens: string[]; verb?: 'divide' | 'multiply' | 'add' | 'subtract' }
  | { kind: 'connector'; role: 'by' | 'and' | 'to' | 'from'; rawTokens: string[] }
  | { kind: 'calculus'; op: 'diff' | 'int'; scientific: true; rawTokens: string[] }
  | { kind: 'calc_sep'; role: 'at' | 'from' | 'to'; rawTokens: string[] }
  | { kind: 'graph'; op: GraphVoiceAction['action']; scientific: true; rawTokens: string[] }
  | { kind: 'dx'; rawTokens: string[] }
  | { kind: 'postfix'; value: string; scientific?: boolean; rawTokens: string[] }
  | { kind: 'postfix_wrap'; fn: string; scientific: true; rawTokens: string[] }
  | { kind: 'func'; value: string; scientific: boolean; rawTokens: string[] }
  | { kind: 'lparen'; rawTokens: string[] }
  | { kind: 'rparen'; rawTokens: string[] }
  | { kind: 'equals'; rawTokens: string[] }
  | { kind: 'command'; command: VoiceCommand; rawTokens: string[] };

interface PhraseRule {
  words: string[];
  make: (rawTokens: string[]) => InternalItem;
}

const PHRASE_RULES: PhraseRule[] = [
  // Multi-word commands
  { words: ['clear', 'all'], make: (r) => ({ kind: 'command', command: 'clear', rawTokens: r }) },
  { words: ['all', 'clear'], make: (r) => ({ kind: 'command', command: 'clear', rawTokens: r }) },
  { words: ['reset', 'all'], make: (r) => ({ kind: 'command', command: 'clear', rawTokens: r }) },
  { words: ['delete', 'last'], make: (r) => ({ kind: 'command', command: 'backspace', rawTokens: r }) },
  { words: ['go', 'back'], make: (r) => ({ kind: 'command', command: 'backspace', rawTokens: r }) },
  { words: ['scientific', 'mode'], make: (r) => ({ kind: 'command', command: 'mode_scientific', rawTokens: r }) },
  { words: ['normal', 'mode'], make: (r) => ({ kind: 'command', command: 'mode_normal', rawTokens: r }) },
  { words: ['standard', 'mode'], make: (r) => ({ kind: 'command', command: 'mode_normal', rawTokens: r }) },
  { words: ['basic', 'mode'], make: (r) => ({ kind: 'command', command: 'mode_normal', rawTokens: r }) },
  { words: ['degree', 'mode'], make: (r) => ({ kind: 'command', command: 'deg', rawTokens: r }) },
  { words: ['degrees', 'mode'], make: (r) => ({ kind: 'command', command: 'deg', rawTokens: r }) },
  { words: ['radian', 'mode'], make: (r) => ({ kind: 'command', command: 'rad', rawTokens: r }) },
  { words: ['radians', 'mode'], make: (r) => ({ kind: 'command', command: 'rad', rawTokens: r }) },
  { words: ['gradian', 'mode'], make: (r) => ({ kind: 'command', command: 'grad', rawTokens: r }) },
  { words: ['gradians', 'mode'], make: (r) => ({ kind: 'command', command: 'grad', rawTokens: r }) },
  { words: ['grad', 'mode'], make: (r) => ({ kind: 'command', command: 'grad', rawTokens: r }) },

  // Angle conversion phrases
  { words: ['degrees', 'to', 'radians', 'of'], make: (r) => ({ kind: 'func', value: 'deg2rad', scientific: true, rawTokens: r }) },
  { words: ['radians', 'to', 'degrees', 'of'], make: (r) => ({ kind: 'func', value: 'rad2deg', scientific: true, rawTokens: r }) },
  { words: ['degrees', 'to', 'gradians', 'of'], make: (r) => ({ kind: 'func', value: 'deg2grad', scientific: true, rawTokens: r }) },
  { words: ['gradians', 'to', 'degrees', 'of'], make: (r) => ({ kind: 'func', value: 'grad2deg', scientific: true, rawTokens: r }) },
  { words: ['degrees', 'to', 'radians'], make: (r) => ({ kind: 'postfix_wrap', fn: 'deg2rad', scientific: true, rawTokens: r }) },
  { words: ['degrees', 'in', 'radians'], make: (r) => ({ kind: 'postfix_wrap', fn: 'deg2rad', scientific: true, rawTokens: r }) },
  { words: ['radians', 'to', 'degrees'], make: (r) => ({ kind: 'postfix_wrap', fn: 'rad2deg', scientific: true, rawTokens: r }) },
  { words: ['radians', 'in', 'degrees'], make: (r) => ({ kind: 'postfix_wrap', fn: 'rad2deg', scientific: true, rawTokens: r }) },
  { words: ['degrees', 'to', 'gradians'], make: (r) => ({ kind: 'postfix_wrap', fn: 'deg2grad', scientific: true, rawTokens: r }) },
  { words: ['degrees', 'in', 'gradians'], make: (r) => ({ kind: 'postfix_wrap', fn: 'deg2grad', scientific: true, rawTokens: r }) },
  { words: ['gradians', 'to', 'degrees'], make: (r) => ({ kind: 'postfix_wrap', fn: 'grad2deg', scientific: true, rawTokens: r }) },
  { words: ['gradians', 'in', 'degrees'], make: (r) => ({ kind: 'postfix_wrap', fn: 'grad2deg', scientific: true, rawTokens: r }) },

  // Graph & curve commands
  { words: ['polar', 'curve'], make: (r) => ({ kind: 'graph', op: 'plot_polar', scientific: true, rawTokens: r }) },
  { words: ['plot', 'polar'], make: (r) => ({ kind: 'graph', op: 'plot_polar', scientific: true, rawTokens: r }) },
  { words: ['graph', 'polar'], make: (r) => ({ kind: 'graph', op: 'plot_polar', scientific: true, rawTokens: r }) },
  { words: ['plot', 'curve'], make: (r) => ({ kind: 'graph', op: 'plot_cartesian', scientific: true, rawTokens: r }) },
  { words: ['draw', 'curve'], make: (r) => ({ kind: 'graph', op: 'plot_cartesian', scientific: true, rawTokens: r }) },
  { words: ['graph', 'curve'], make: (r) => ({ kind: 'graph', op: 'plot_cartesian', scientific: true, rawTokens: r }) },
  { words: ['open', 'graph'], make: (r) => ({ kind: 'graph', op: 'open_graph', scientific: true, rawTokens: r }) },
  { words: ['show', 'graph'], make: (r) => ({ kind: 'graph', op: 'open_graph', scientific: true, rawTokens: r }) },
  { words: ['open', 'curves'], make: (r) => ({ kind: 'graph', op: 'open_graph', scientific: true, rawTokens: r }) },
  { words: ['clear', 'graph'], make: (r) => ({ kind: 'graph', op: 'clear_graph', scientific: true, rawTokens: r }) },
  { words: ['clear', 'curves'], make: (r) => ({ kind: 'graph', op: 'clear_graph', scientific: true, rawTokens: r }) },
  { words: ['show', 'tangent', 'at'], make: (r) => ({ kind: 'graph', op: 'show_tangent', scientific: true, rawTokens: r }) },
  { words: ['show', 'tangent'], make: (r) => ({ kind: 'graph', op: 'show_tangent', scientific: true, rawTokens: r }) },
  { words: ['tangent', 'line', 'at'], make: (r) => ({ kind: 'graph', op: 'show_tangent', scientific: true, rawTokens: r }) },
  { words: ['tangent', 'at'], make: (r) => ({ kind: 'graph', op: 'show_tangent', scientific: true, rawTokens: r }) },
  { words: ['shade', 'integral'], make: (r) => ({ kind: 'graph', op: 'shade_integral', scientific: true, rawTokens: r }) },
  { words: ['graph', 'integral'], make: (r) => ({ kind: 'graph', op: 'shade_integral', scientific: true, rawTokens: r }) },
  { words: ['area', 'under', 'curve'], make: (r) => ({ kind: 'graph', op: 'shade_integral', scientific: true, rawTokens: r }) },

  // Multi-word calculus & exponents (longest first)
  { words: ['definite', 'integral', 'of'], make: (r) => ({ kind: 'calculus', op: 'int', scientific: true, rawTokens: r }) },
  { words: ['indefinite', 'integral', 'of'], make: (r) => ({ kind: 'calculus', op: 'int', scientific: true, rawTokens: r }) },
  { words: ['integration', 'of'], make: (r) => ({ kind: 'calculus', op: 'int', scientific: true, rawTokens: r }) },
  { words: ['integral', 'of'], make: (r) => ({ kind: 'calculus', op: 'int', scientific: true, rawTokens: r }) },
  { words: ['differentiation', 'of'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['derivative', 'of'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'by', 'dx', 'of'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'by', 'dx'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'over', 'dx', 'of'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'over', 'dx'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'dx', 'of'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', 'dx'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },
  { words: ['d', '/', 'dx'], make: (r) => ({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: r }) },

  { words: ['at', 'x', 'equal', 'to'], make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }) },
  { words: ['at', 'x', 'equals'], make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }) },
  { words: ['at', 'x', '='], make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }) },
  { words: ['when', 'x', 'equals'], make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }) },
  { words: ['where', 'x', 'equals'], make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }) },
  { words: ['variable', 'x'], make: (r) => ({ kind: 'var', value: 'x', scientific: true, rawTokens: r }) },

  { words: ['raised', 'to', 'the', 'power', 'of'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'power', 'of'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'power'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'second', 'power'], make: (r) => ({ kind: 'postfix', value: '²', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'third', 'power'], make: (r) => ({ kind: 'postfix', value: '³', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'fourth', 'power'], make: (r) => ({ kind: 'postfix', value: '^4', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'fifth', 'power'], make: (r) => ({ kind: 'postfix', value: '^5', scientific: true, rawTokens: r }) },
  { words: ['to', 'the', 'sixth', 'power'], make: (r) => ({ kind: 'postfix', value: '^6', scientific: true, rawTokens: r }) },
  { words: ['to', 'the'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['raised', 'to'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['power', 'of'], make: (r) => ({ kind: 'op', value: '^', scientific: true, rawTokens: r }) },
  { words: ['exponential', 'of'], make: (r) => ({ kind: 'func', value: 'exp', scientific: true, rawTokens: r }) },
  { words: ['exp', 'of'], make: (r) => ({ kind: 'func', value: 'exp', scientific: true, rawTokens: r }) },

  { words: ['square', 'root', 'of'], make: (r) => ({ kind: 'func', value: 'sqrt', scientific: true, rawTokens: r }) },
  { words: ['square', 'root'], make: (r) => ({ kind: 'func', value: 'sqrt', scientific: true, rawTokens: r }) },
  { words: ['cube', 'root', 'of'], make: (r) => ({ kind: 'func', value: 'cbrt', scientific: true, rawTokens: r }) },
  { words: ['cube', 'root'], make: (r) => ({ kind: 'func', value: 'cbrt', scientific: true, rawTokens: r }) },
  { words: ['cubic', 'root', 'of'], make: (r) => ({ kind: 'func', value: 'cbrt', scientific: true, rawTokens: r }) },
  { words: ['cubic', 'root'], make: (r) => ({ kind: 'func', value: 'cbrt', scientific: true, rawTokens: r }) },
  { words: ['root', 'of'], make: (r) => ({ kind: 'func', value: 'sqrt', scientific: true, rawTokens: r }) },

  { words: ['natural', 'logarithm', 'of'], make: (r) => ({ kind: 'func', value: 'ln', scientific: true, rawTokens: r }) },
  { words: ['natural', 'logarithm'], make: (r) => ({ kind: 'func', value: 'ln', scientific: true, rawTokens: r }) },
  { words: ['natural', 'log', 'of'], make: (r) => ({ kind: 'func', value: 'ln', scientific: true, rawTokens: r }) },
  { words: ['natural', 'log'], make: (r) => ({ kind: 'func', value: 'ln', scientific: true, rawTokens: r }) },
  { words: ['logarithm', 'of'], make: (r) => ({ kind: 'func', value: 'log', scientific: true, rawTokens: r }) },
  { words: ['log', 'of'], make: (r) => ({ kind: 'func', value: 'log', scientific: true, rawTokens: r }) },

  { words: ['absolute', 'value', 'of'], make: (r) => ({ kind: 'func', value: 'abs', scientific: true, rawTokens: r }) },
  { words: ['absolute', 'value'], make: (r) => ({ kind: 'func', value: 'abs', scientific: true, rawTokens: r }) },
  { words: ['absolute', 'of'], make: (r) => ({ kind: 'func', value: 'abs', scientific: true, rawTokens: r }) },

  { words: ['hyperbolic', 'sine', 'of'], make: (r) => ({ kind: 'func', value: 'sinh', scientific: true, rawTokens: r }) },
  { words: ['hyperbolic', 'sine'], make: (r) => ({ kind: 'func', value: 'sinh', scientific: true, rawTokens: r }) },
  { words: ['hyperbolic', 'cosine', 'of'], make: (r) => ({ kind: 'func', value: 'cosh', scientific: true, rawTokens: r }) },
  { words: ['hyperbolic', 'cosine'], make: (r) => ({ kind: 'func', value: 'cosh', scientific: true, rawTokens: r }) },
  { words: ['hyperbolic', 'tangent', 'of'], make: (r) => ({ kind: 'func', value: 'tanh', scientific: true, rawTokens: r }) },
  { words: ['hyperbolic', 'tangent'], make: (r) => ({ kind: 'func', value: 'tanh', scientific: true, rawTokens: r }) },

  { words: ['inverse', 'sine', 'of'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'sin', 'of'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'sine'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'sin'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['arc', 'sine', 'of'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['arc', 'sin', 'of'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['arc', 'sine'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['arc', 'sin'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },
  { words: ['arcsin', 'of'], make: (r) => ({ kind: 'func', value: 'asin', scientific: true, rawTokens: r }) },

  { words: ['inverse', 'cosine', 'of'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'cos', 'of'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'cosine'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'cos'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['arc', 'cosine', 'of'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['arc', 'cos', 'of'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['arc', 'cosine'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['arc', 'cos'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },
  { words: ['arccos', 'of'], make: (r) => ({ kind: 'func', value: 'acos', scientific: true, rawTokens: r }) },

  { words: ['inverse', 'tangent', 'of'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'tan', 'of'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'tangent'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['inverse', 'tan'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['arc', 'tangent', 'of'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['arc', 'tan', 'of'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['arc', 'tangent'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['arc', 'tan'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },
  { words: ['arctan', 'of'], make: (r) => ({ kind: 'func', value: 'atan', scientific: true, rawTokens: r }) },

  { words: ['sine', 'of'], make: (r) => ({ kind: 'func', value: 'sin', scientific: true, rawTokens: r }) },
  { words: ['sin', 'of'], make: (r) => ({ kind: 'func', value: 'sin', scientific: true, rawTokens: r }) },
  { words: ['sign', 'of'], make: (r) => ({ kind: 'func', value: 'sin', scientific: true, rawTokens: r }) },
  { words: ['cosine', 'of'], make: (r) => ({ kind: 'func', value: 'cos', scientific: true, rawTokens: r }) },
  { words: ['cos', 'of'], make: (r) => ({ kind: 'func', value: 'cos', scientific: true, rawTokens: r }) },
  { words: ['tangent', 'of'], make: (r) => ({ kind: 'func', value: 'tan', scientific: true, rawTokens: r }) },
  { words: ['tan', 'of'], make: (r) => ({ kind: 'func', value: 'tan', scientific: true, rawTokens: r }) },

  // Multi-word basic operators
  { words: ['divided', 'by'], make: (r) => ({ kind: 'op', value: '÷', rawTokens: r }) },
  { words: ['divide', 'by'], make: (r) => ({ kind: 'op', value: '÷', rawTokens: r }) },
  { words: ['multiplied', 'by'], make: (r) => ({ kind: 'op', value: '×', rawTokens: r }) },
  { words: ['multiply', 'by'], make: (r) => ({ kind: 'op', value: '×', rawTokens: r }) },
  { words: ['added', 'to'], make: (r) => ({ kind: 'op', value: '+', rawTokens: r }) },
  { words: ['take', 'away'], make: (r) => ({ kind: 'op', value: '-', rawTokens: r }) },
  { words: ['equal', 'to'], make: (r) => ({ kind: 'equals', rawTokens: r }) },
  { words: ['equals', 'to'], make: (r) => ({ kind: 'equals', rawTokens: r }) },

  // Grouping
  { words: ['open', 'parenthesis'], make: (r) => ({ kind: 'lparen', rawTokens: r }) },
  { words: ['open', 'bracket'], make: (r) => ({ kind: 'lparen', rawTokens: r }) },
  { words: ['left', 'parenthesis'], make: (r) => ({ kind: 'lparen', rawTokens: r }) },
  { words: ['left', 'bracket'], make: (r) => ({ kind: 'lparen', rawTokens: r }) },
  { words: ['close', 'parenthesis'], make: (r) => ({ kind: 'rparen', rawTokens: r }) },
  { words: ['close', 'bracket'], make: (r) => ({ kind: 'rparen', rawTokens: r }) },
  { words: ['right', 'parenthesis'], make: (r) => ({ kind: 'rparen', rawTokens: r }) },
  { words: ['right', 'bracket'], make: (r) => ({ kind: 'rparen', rawTokens: r }) },

  // Constants & Greek uppercase symbols
  { words: ["euler's", 'number'], make: (r) => ({ kind: 'const', value: 'e', scientific: true, rawTokens: r }) },
  { words: ['eulers', 'number'], make: (r) => ({ kind: 'const', value: 'e', scientific: true, rawTokens: r }) },
  ...MATH_UPPERCASE_GREEK.map((g) => ({
    words: g.name.split(' '),
    make: (r: string[]): InternalItem => ({ kind: 'var', value: g.symbol, scientific: true, rawTokens: r }),
  })),
  ...GREEK_ALPHABET.filter((g) => g.symbol !== 'π').flatMap((g): PhraseRule[] => [
    {
      words: ['at', g.name, 'equals'],
      make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }),
    },
    {
      words: ['at', g.name, 'equal', 'to'],
      make: (r) => ({ kind: 'calc_sep', role: 'at', rawTokens: r }),
    },
  ]),
];

// Sort longest phrases first
PHRASE_RULES.sort((a, b) => b.words.length - a.words.length);

function parseNumberSequence(
  pieces: RawPiece[],
  startIdx: number
): { value: string; consumed: number; rawTokens: string[] } | null {
  let idx = startIdx;
  const first = pieces[idx]?.lower;

  // Handle direct numeric literal like "42" or "3.14" or ".5"
  if (first && (/^\d+(\.\d+)?$/.test(first) || /^\.\d+$/.test(first))) {
    // Check if followed by scale word like "5 thousand" or "2.5 million"
    const next = pieces[idx + 1]?.lower;
    if (next && next in SCALES && !first.includes('.')) {
      const val = Number(first) * SCALES[next];
      return {
        value: String(val),
        consumed: 2,
        rawTokens: [pieces[idx].raw, pieces[idx + 1].raw],
      };
    }
    if (next && next in SCALES && first.includes('.')) {
      const val = Number(first) * SCALES[next];
      return {
        value: String(val),
        consumed: 2,
        rawTokens: [pieces[idx].raw, pieces[idx + 1].raw],
      };
    }
    return {
      value: first.startsWith('.') ? `0${first}` : first,
      consumed: 1,
      rawTokens: [pieces[idx].raw],
    };
  }

  // Handle "a hundred" / "a thousand" / "a million" / "a billion"
  if (first === 'a' && pieces[idx + 1]?.lower && pieces[idx + 1].lower in SCALES) {
    // Fall through to compound word parser treating "a" as 1
  } else if (
    first &&
    !(first in ONES) &&
    !(first in TEENS) &&
    !(first in TENS) &&
    !(first in SCALES) &&
    !((first === 'point' || first === 'dot' || first === 'decimal') && pieces[idx + 1] && isNumberWord(pieces[idx + 1].lower))
  ) {
    return null;
  }

  let total = 0;
  let current = 0;
  let hasIntegerPart = false;
  let inDecimal = false;
  let decimalDigits = '';
  const rawTokens: string[] = [];

  while (idx < pieces.length) {
    const w = pieces[idx].lower;

    if (!inDecimal) {
      if (w === 'a' && rawTokens.length === 0 && pieces[idx + 1]?.lower in SCALES) {
        current = 1;
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if (w in ONES) {
        // If we already accumulated a ones/teens digit without tens/hundred before it, stop (separate number)
        if (current % 10 !== 0 || (current > 0 && current < 20)) {
          break;
        }
        current += ONES[w];
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if (w in TEENS) {
        if (current % 100 !== 0) {
          break;
        }
        current += TEENS[w];
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if (w in TENS) {
        if (current % 100 !== 0) {
          break;
        }
        current += TENS[w];
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if (w === 'hundred') {
        if (current === 0) current = 1;
        current *= 100;
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if (w in SCALES && w !== 'hundred') {
        if (current === 0 && total === 0) current = 1;
        total += current * SCALES[w];
        current = 0;
        hasIntegerPart = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      // Allow "and" strictly inside compound English numbers e.g. "one hundred and twenty"
      if (w === 'and' && hasIntegerPart && pieces[idx + 1] && isNumberWord(pieces[idx + 1].lower)) {
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      if ((w === 'point' || w === 'dot' || w === 'decimal') && pieces[idx + 1] && isNumberWord(pieces[idx + 1].lower)) {
        inDecimal = true;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }

      break;
    } else {
      // Decimal part: read digit words or multi-digit literals e.g. "point one four" or "point fourteen" or "point 14"
      if (/^\d+$/.test(w)) {
        decimalDigits += w;
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }
      if (w in ONES) {
        decimalDigits += String(ONES[w]);
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }
      if (w in TEENS) {
        decimalDigits += String(TEENS[w]);
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }
      if (w in TENS) {
        decimalDigits += String(TENS[w]);
        rawTokens.push(pieces[idx].raw);
        idx++;
        continue;
      }
      break;
    }
  }

  if (rawTokens.length === 0) return null;
  const intValue = total + current;
  const valueStr = inDecimal ? `${hasIntegerPart ? intValue : 0}.${decimalDigits || '0'}` : String(intValue);
  return {
    value: valueStr,
    consumed: idx - startIdx,
    rawTokens,
  };
}

function isValueToken(item: InternalItem | undefined): boolean {
  if (!item) return false;
  return (
    item.kind === 'number' ||
    item.kind === 'const' ||
    item.kind === 'var' ||
    item.kind === 'rparen' ||
    item.kind === 'postfix'
  );
}

function rewriteAndEmitSegment(segment: InternalItem[]): { tokens: string[]; startsWithBinaryOp: boolean } {
  const rewritten: InternalItem[] = [];
  for (let i = 0; i < segment.length; i++) {
    const curr = segment[i];
    const prev = rewritten[rewritten.length - 1];

    if (curr.kind === 'dx') continue;

    // Prefix verb occurs at start, after '(' or after another operator/func (NOT after a value)
    if (curr.kind === 'op' && curr.verb && !isValueToken(prev)) {
      let connIdx = -1;
      for (let j = i + 1; j < segment.length; j++) {
        const candidate = segment[j];
        if (candidate.kind === 'connector') {
          if (
            (curr.verb === 'divide' && candidate.role === 'by') ||
            (curr.verb === 'multiply' && (candidate.role === 'by' || candidate.role === 'and')) ||
            (curr.verb === 'add' && (candidate.role === 'and' || candidate.role === 'to')) ||
            (curr.verb === 'subtract' && candidate.role === 'from')
          ) {
            connIdx = j;
            break;
          }
        }
      }

      if (connIdx > i + 1 && connIdx + 1 < segment.length) {
        const argA = segment.slice(i + 1, connIdx);
        let endB = connIdx + 1;
        while (endB < segment.length && segment[endB].kind !== 'connector') {
          const itemB = segment[endB];
          if (itemB.kind === 'op' && !itemB.verb && endB > connIdx + 1) {
            break;
          }
          endB++;
        }
        const argB = segment.slice(connIdx + 1, endB);

        if (curr.verb === 'subtract') {
          rewritten.push(...argB, { kind: 'op', value: '-', rawTokens: curr.rawTokens }, ...argA);
        } else {
          rewritten.push(...argA, { kind: 'op', value: curr.value, rawTokens: curr.rawTokens }, ...argB);
        }
        i = endB - 1;
        continue;
      }
    }

    if (curr.kind === 'connector') {
      continue;
    }

    rewritten.push(curr);
  }

  const tokens: string[] = [];
  let pendingAutoCloseFunc = 0;
  let explicitParenDepth = 0;

  for (let i = 0; i < rewritten.length; i++) {
    const item = rewritten[i];

    if (item.kind === 'func') {
      const symbol = item.value === 'sqrt' ? '√' : item.value === 'cbrt' ? '∛' : item.value;
      if (rewritten[i + 1]?.kind === 'lparen') {
        tokens.push(`${symbol}(`);
        i++;
        explicitParenDepth++;
      } else {
        tokens.push(`${symbol}(`);
        pendingAutoCloseFunc++;
      }
      continue;
    }

    if (item.kind === 'lparen') {
      tokens.push('(');
      explicitParenDepth++;
      continue;
    }

    if (item.kind === 'rparen') {
      tokens.push(')');
      if (explicitParenDepth > 0) explicitParenDepth--;
      continue;
    }

    if (item.kind === 'number' || item.kind === 'const' || item.kind === 'var') {
      const displayVal = item.kind === 'const' && item.value === 'pi' ? 'π' : item.value;
      tokens.push(displayVal);
      const next = rewritten[i + 1];
      const nextIsPostfixOrPow =
        next?.kind === 'postfix' || (next?.kind === 'op' && next.value === '^') || next?.kind === 'var';
      if (pendingAutoCloseFunc > 0 && explicitParenDepth === 0 && !nextIsPostfixOrPow) {
        while (pendingAutoCloseFunc > 0) {
          tokens.push(')');
          pendingAutoCloseFunc--;
        }
      }
      continue;
    }

    if (item.kind === 'postfix_wrap') {
      const last = tokens.pop();
      if (last) {
        tokens.push(`${item.fn}(${last})`);
      }
      continue;
    }

    if (item.kind === 'postfix') {
      tokens.push(item.value);
      const next = rewritten[i + 1];
      if (pendingAutoCloseFunc > 0 && explicitParenDepth === 0 && next?.kind !== 'postfix') {
        while (pendingAutoCloseFunc > 0) {
          tokens.push(')');
          pendingAutoCloseFunc--;
        }
      }
      continue;
    }

    if (item.kind === 'op') {
      tokens.push(item.value);
      continue;
    }
  }

  while (pendingAutoCloseFunc > 0) {
    tokens.push(')');
    pendingAutoCloseFunc--;
  }
  while (explicitParenDepth > 0) {
    tokens.push(')');
    explicitParenDepth--;
  }

  const first = rewritten[0];
  const startsWithBinaryOp =
    first?.kind === 'op' &&
    first.value !== '-' &&
    first.value !== '+';

  return { tokens, startsWithBinaryOp };
}

/**
 * Rewrites English prefix-verb patterns, calculus wrappers (diff/int), and auto-closes unary functions.
 */
function structureItems(items: InternalItem[]): {
  tokens: string[];
  command: VoiceCommand | null;
  graphAction: GraphVoiceAction | null;
  requiresScientific: boolean;
  startsWithBinaryOp: boolean;
} {
  let command: VoiceCommand | null = null;
  let requiresScientific = false;

  const mathItems: InternalItem[] = [];
  for (const item of items) {
    if (item.kind === 'command') {
      command = item.command;
      continue;
    }
    if (item.kind === 'equals') {
      command = 'equals';
      continue;
    }
    if ('scientific' in item && item.scientific) {
      requiresScientific = true;
    }
    mathItems.push(item);
  }

  const graphIdx = mathItems.findIndex((it) => it.kind === 'graph');
  if (graphIdx !== -1) {
    const graphItem = mathItems[graphIdx] as Extract<InternalItem, { kind: 'graph' }>;
    const body = mathItems.slice(graphIdx + 1);

    if (graphItem.op === 'open_graph' || graphItem.op === 'clear_graph') {
      return {
        tokens: [],
        command,
        graphAction: { action: graphItem.op },
        requiresScientific: true,
        startsWithBinaryOp: false,
      };
    }

    if (graphItem.op === 'show_tangent') {
      const atIdx = body.findIndex((it) => it.kind === 'calc_sep' && it.role === 'at');
      const targetSlice = atIdx !== -1 ? body.slice(atIdx + 1) : body;
      const pointExpr = rewriteAndEmitSegment(targetSlice).tokens.join('');
      return {
        tokens: [],
        command,
        graphAction: { action: 'show_tangent', point: pointExpr || '0' },
        requiresScientific: true,
        startsWithBinaryOp: false,
      };
    }

    if (graphItem.op === 'shade_integral') {
      const fromIdx = body.findIndex((it) => it.kind === 'calc_sep' && it.role === 'from');
      const toIdx = body.findIndex((it, idx) => idx > fromIdx && it.kind === 'calc_sep' && it.role === 'to');
      if (fromIdx !== -1 && toIdx > fromIdx + 1 && toIdx + 1 < body.length) {
        const fromExpr = rewriteAndEmitSegment(body.slice(fromIdx + 1, toIdx)).tokens.join('');
        const toExpr = rewriteAndEmitSegment(body.slice(toIdx + 1)).tokens.join('');
        return {
          tokens: [],
          command,
          graphAction: { action: 'shade_integral', from: fromExpr, to: toExpr },
          requiresScientific: true,
          startsWithBinaryOp: false,
        };
      }
      return {
        tokens: [],
        command,
        graphAction: { action: 'shade_integral' },
        requiresScientific: true,
        startsWithBinaryOp: false,
      };
    }

    const expr = rewriteAndEmitSegment(body).tokens.join('');
    return {
      tokens: expr ? [expr] : [],
      command,
      graphAction: {
        action: graphItem.op,
        expression: expr || undefined,
      },
      requiresScientific: true,
      startsWithBinaryOp: false,
    };
  }

  const calcIdx = mathItems.findIndex((it) => it.kind === 'calculus');
  if (calcIdx !== -1) {
    const calcItem = mathItems[calcIdx] as Extract<InternalItem, { kind: 'calculus' }>;
    const body = mathItems.slice(calcIdx + 1);

    if (calcItem.op === 'diff') {
      const atIdx = body.findIndex((it) => it.kind === 'calc_sep' && it.role === 'at');
      if (atIdx !== -1 && atIdx + 1 < body.length) {
        const exprTokens = rewriteAndEmitSegment(body.slice(0, atIdx)).tokens.join('');
        const pointTokens = rewriteAndEmitSegment(body.slice(atIdx + 1)).tokens.join('');
        return {
          tokens: [`diff(${exprTokens}, ${pointTokens})`],
          command,
          graphAction: null,
          requiresScientific: true,
          startsWithBinaryOp: false,
        };
      }
      const exprTokens = rewriteAndEmitSegment(body).tokens.join('');
      return {
        tokens: [`diff(${exprTokens})`],
        command,
        graphAction: null,
        requiresScientific: true,
        startsWithBinaryOp: false,
      };
    }

    // Integration: int(...)
    const fromIdx = body.findIndex((it) => it.kind === 'calc_sep' && it.role === 'from');
    const toIdx = body.findIndex((it, idx) => idx > fromIdx && it.kind === 'calc_sep' && it.role === 'to');
    if (fromIdx !== -1 && toIdx > fromIdx + 1 && toIdx + 1 < body.length) {
      const exprTokens = rewriteAndEmitSegment(body.slice(0, fromIdx)).tokens.join('');
      const aTokens = rewriteAndEmitSegment(body.slice(fromIdx + 1, toIdx)).tokens.join('');
      const bTokens = rewriteAndEmitSegment(body.slice(toIdx + 1)).tokens.join('');
      return {
        tokens: [`int(${exprTokens}, ${aTokens}, ${bTokens})`],
        command,
        graphAction: null,
        requiresScientific: true,
        startsWithBinaryOp: false,
      };
    }
    const exprTokens = rewriteAndEmitSegment(body).tokens.join('');
    return {
      tokens: [`int(${exprTokens})`],
      command,
      graphAction: null,
      requiresScientific: true,
      startsWithBinaryOp: false,
    };
  }

  const { tokens, startsWithBinaryOp } = rewriteAndEmitSegment(mathItems);
  return {
    tokens,
    command,
    graphAction: null,
    requiresScientific,
    startsWithBinaryOp,
  };
}

export function parseVoiceInput(
  transcript: string,
  _mode: CalculatorMode = 'scientific'
): VoiceParseResult {
  const pieces = tokenizeTranscript(transcript);
  const analysis: TokenAnalysis[] = [];
  const items: InternalItem[] = [];
  const acceptedTokens: string[] = [];
  const ignoredWords: string[] = [];

  const markAccepted = (
    rawList: string[],
    category: Exclude<TokenCategory, 'ignored'>,
    mappedTo: string
  ) => {
    for (const r of rawList) {
      analysis.push({ raw: r, accepted: true, category, mappedTo });
      acceptedTokens.push(r);
    }
  };

  const markIgnored = (raw: string) => {
    analysis.push({ raw, accepted: false, category: 'ignored' });
    ignoredWords.push(raw);
  };

  let idx = 0;
  while (idx < pieces.length) {
    // 1. Try multi-word phrase rules
    let matchedPhrase: PhraseRule | null = null;
    for (const rule of PHRASE_RULES) {
      if (idx + rule.words.length <= pieces.length) {
        let allMatch = true;
        for (let k = 0; k < rule.words.length; k++) {
          if (pieces[idx + k].lower !== rule.words[k]) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          matchedPhrase = rule;
          break;
        }
      }
    }

    if (matchedPhrase) {
      const rawSlice = pieces
        .slice(idx, idx + matchedPhrase.words.length)
        .map((p) => p.raw);
      const item = matchedPhrase.make(rawSlice);
      items.push(item);

      if (item.kind === 'command') {
        markAccepted(rawSlice, 'command', item.command);
      } else if (item.kind === 'equals') {
        markAccepted(rawSlice, 'command', '=');
      } else if (item.kind === 'func') {
        markAccepted(rawSlice, 'function', item.value);
      } else if (item.kind === 'calculus') {
        markAccepted(rawSlice, 'function', item.op);
      } else if (item.kind === 'graph') {
        markAccepted(rawSlice, 'command', item.op);
      } else if (item.kind === 'postfix_wrap') {
        markAccepted(rawSlice, 'function', item.fn);
      } else if (item.kind === 'calc_sep') {
        markAccepted(rawSlice, 'operator', item.role);
      } else if (item.kind === 'const' || item.kind === 'var') {
        markAccepted(rawSlice, 'constant', item.value);
      } else if (item.kind === 'lparen' || item.kind === 'rparen') {
        markAccepted(rawSlice, 'grouping', item.kind === 'lparen' ? '(' : ')');
      } else if (item.kind === 'op' || item.kind === 'postfix') {
        markAccepted(rawSlice, 'operator', item.value);
      }

      idx += matchedPhrase.words.length;
      continue;
    }

    // 2. Try number / amount parsing (digits or number words)
    const numMatch = parseNumberSequence(pieces, idx);
    if (numMatch) {
      items.push({ kind: 'number', value: numMatch.value, rawTokens: numMatch.rawTokens });
      markAccepted(numMatch.rawTokens, 'number', numMatch.value);
      idx += numMatch.consumed;
      continue;
    }

    // 3. Single-word math tokens
    const piece = pieces[idx];
    const w = piece.lower;
    const prevItem = items[items.length - 1];
    const hasCalculus = items.some((it) => it.kind === 'calculus');
    const hasGraph = items.some((it) => it.kind === 'graph');
    const hasCalculusOrGraph = hasCalculus || hasGraph;
    const hasIntFrom = items.some((it) => it.kind === 'calc_sep' && it.role === 'from');

    // Graph / plot triggers
    if (w === 'plot' || w === 'graph') {
      items.push({ kind: 'graph', op: 'plot_cartesian', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'plot');
      idx++;
      continue;
    }

    // Calculus keywords & separators
    if (w === 'differentiate' || w === 'derivative' || w === 'diff') {
      items.push({ kind: 'calculus', op: 'diff', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'diff');
      idx++;
      continue;
    }
    if (w === 'integrate' || w === 'integral' || w === 'int' || w === '∫') {
      items.push({ kind: 'calculus', op: 'int', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', '∫');
      idx++;
      continue;
    }
    if (hasCalculus && (w === 'dx' || (w === 'd' && pieces[idx + 1] && (pieces[idx + 1].lower === 'x' || pieces[idx + 1].lower in GREEK_VOICE_MAP)))) {
      if (w === 'dx') {
        items.push({ kind: 'dx', rawTokens: [piece.raw] });
        markAccepted([piece.raw], 'operator', 'dx');
        idx++;
        continue;
      }
      const nextRaw = pieces[idx + 1].raw;
      items.push({ kind: 'dx', rawTokens: [piece.raw, nextRaw] });
      markAccepted([piece.raw, nextRaw], 'operator', `d${nextRaw}`);
      idx += 2;
      continue;
    }
    if (hasCalculusOrGraph && w === 'at') {
      items.push({ kind: 'calc_sep', role: 'at', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', 'at');
      idx++;
      continue;
    }
    if (hasCalculusOrGraph && w === 'from' && !items.some((it) => it.kind === 'op' && it.verb === 'subtract')) {
      items.push({ kind: 'calc_sep', role: 'from', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', 'from');
      idx++;
      continue;
    }
    if (hasIntFrom && w === 'to') {
      items.push({ kind: 'calc_sep', role: 'to', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', 'to');
      idx++;
      continue;
    }

    // Special case: "percent of" -> "%" + "×"
    if ((w === 'percent' || w === 'percentage' || w === '%') && pieces[idx + 1]?.lower === 'of') {
      const rawSlice = [piece.raw, pieces[idx + 1].raw];
      items.push({ kind: 'postfix', value: '%', rawTokens: [piece.raw] });
      items.push({ kind: 'op', value: '×', rawTokens: [pieces[idx + 1].raw] });
      markAccepted(rawSlice, 'operator', '% ×');
      idx += 2;
      continue;
    }

    // Basic Operators
    if (w === 'plus' || w === '+') {
      items.push({ kind: 'op', value: '+', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '+');
      idx++;
      continue;
    }
    if (w === 'add') {
      items.push({ kind: 'op', value: '+', verb: 'add', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '+');
      idx++;
      continue;
    }
    if (w === 'minus' || w === '-' || w === '−' || w === 'less' || w === 'negative') {
      items.push({ kind: 'op', value: '-', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '-');
      idx++;
      continue;
    }
    if (w === 'subtract') {
      items.push({ kind: 'op', value: '-', verb: 'subtract', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '-');
      idx++;
      continue;
    }
    if (w === 'times' || w === 'into' || w === '×' || w === '*') {
      items.push({ kind: 'op', value: '×', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '×');
      idx++;
      continue;
    }
    if (w === 'multiply') {
      items.push({ kind: 'op', value: '×', verb: 'multiply', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '×');
      idx++;
      continue;
    }
    // "x" as multiplication (5 x 3) OR algebraic variable (2x + 3x, x^2, calculus, graphing)
    if (w === 'x') {
      const nextLower = pieces[idx + 1]?.lower;
      const isNextNumericOrParen =
        Boolean(pieces[idx + 1]) && (isNumberWord(nextLower!) || nextLower === '(');

      if (isValueToken(prevItem) && !hasCalculusOrGraph && isNextNumericOrParen) {
        items.push({ kind: 'op', value: '×', rawTokens: [piece.raw] });
        markAccepted([piece.raw], 'operator', '×');
        idx++;
        continue;
      }

      const isAlgebraicContext =
        hasCalculusOrGraph ||
        isValueToken(prevItem) ||
        prevItem?.kind === 'op' ||
        prevItem?.kind === 'func' ||
        prevItem?.kind === 'lparen' ||
        nextLower === 'squared' ||
        nextLower === 'cubed' ||
        nextLower === 'square' ||
        nextLower === 'cube' ||
        nextLower === 'power' ||
        nextLower === '^' ||
        nextLower === 'plus' ||
        nextLower === 'minus' ||
        nextLower === 'times' ||
        nextLower === '+' ||
        nextLower === '-' ||
        nextLower === '*';

      if (isAlgebraicContext) {
        items.push({ kind: 'var', value: 'x', scientific: true, rawTokens: [piece.raw] });
        markAccepted([piece.raw], 'constant', 'x');
        idx++;
        continue;
      }
    }

    if (w === 'divide') {
      items.push({ kind: 'op', value: '÷', verb: 'divide', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '÷');
      idx++;
      continue;
    }
    if (w === 'over' || w === '÷' || w === '/') {
      items.push({ kind: 'op', value: '÷', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '÷');
      idx++;
      continue;
    }

    // Connectors ("by", "and", "to", "from") ONLY accepted if a prefix verb appeared earlier
    if (w === 'by' || w === 'and' || w === 'to' || w === 'from') {
      const hasVerbBefore = items.some((it) => it.kind === 'op' && it.verb);
      if (hasVerbBefore) {
        items.push({ kind: 'connector', role: w, rawTokens: [piece.raw] });
        markAccepted([piece.raw], 'operator', w);
        idx++;
        continue;
      }
      // Also allow "10 by 2" -> division when "by" sits directly between two values
      if (w === 'by' && isValueToken(prevItem) && pieces[idx + 1] && isNumberWord(pieces[idx + 1].lower)) {
        items.push({ kind: 'op', value: '÷', rawTokens: [piece.raw] });
        markAccepted([piece.raw], 'operator', '÷');
        idx++;
        continue;
      }
      markIgnored(piece.raw);
      idx++;
      continue;
    }

    if (w === 'percent' || w === 'percentage' || w === '%') {
      items.push({ kind: 'postfix', value: '%', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '%');
      idx++;
      continue;
    }

    if (w === 'mod' || w === 'modulo' || w === 'remainder') {
      items.push({ kind: 'op', value: 'mod', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', 'mod');
      idx++;
      continue;
    }

    // Scientific operators & functions
    if (w === 'power' || w === 'exponent' || w === '^') {
      items.push({ kind: 'op', value: '^', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '^');
      idx++;
      continue;
    }
    if (w === 'squared' || (w === 'square' && isValueToken(prevItem))) {
      items.push({ kind: 'postfix', value: '²', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '²');
      idx++;
      continue;
    }
    if (w === 'cubed' || (w === 'cube' && isValueToken(prevItem))) {
      items.push({ kind: 'postfix', value: '³', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '³');
      idx++;
      continue;
    }
    if (w === 'factorial' || w === '!') {
      items.push({ kind: 'postfix', value: '!', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '!');
      idx++;
      continue;
    }

    if (w === 'root' || w === 'sqrt' || w === '√') {
      items.push({ kind: 'func', value: 'sqrt', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', '√');
      idx++;
      continue;
    }
    if (w === 'cbrt' || w === '∛') {
      items.push({ kind: 'func', value: 'cbrt', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', '∛');
      idx++;
      continue;
    }
    if (w === 'sin' || w === 'sine') {
      items.push({ kind: 'func', value: 'sin', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'sin');
      idx++;
      continue;
    }
    if (w === 'cos' || w === 'cosine') {
      items.push({ kind: 'func', value: 'cos', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'cos');
      idx++;
      continue;
    }
    if (w === 'tan' || w === 'tangent') {
      items.push({ kind: 'func', value: 'tan', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'tan');
      idx++;
      continue;
    }
    if (w === 'asin' || w === 'arcsin') {
      items.push({ kind: 'func', value: 'asin', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'asin');
      idx++;
      continue;
    }
    if (w === 'acos' || w === 'arccos') {
      items.push({ kind: 'func', value: 'acos', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'acos');
      idx++;
      continue;
    }
    if (w === 'atan' || w === 'arctan') {
      items.push({ kind: 'func', value: 'atan', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'atan');
      idx++;
      continue;
    }
    if (w === 'sinh' || w === 'cosh' || w === 'tanh') {
      items.push({ kind: 'func', value: w, scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', w);
      idx++;
      continue;
    }
    if (w === 'log' || w === 'logarithm') {
      items.push({ kind: 'func', value: 'log', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'log');
      idx++;
      continue;
    }
    if (w === 'ln') {
      items.push({ kind: 'func', value: 'ln', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'ln');
      idx++;
      continue;
    }
    if (w === 'abs' || w === 'absolute') {
      items.push({ kind: 'func', value: 'abs', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'abs');
      idx++;
      continue;
    }
    if (w === 'exp' || w === 'exponential') {
      items.push({ kind: 'func', value: 'exp', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'function', 'exp');
      idx++;
      continue;
    }

    // Constants & Greek alphabet symbols
    if (w === 'pi' || w === 'π' || w === 'pie') {
      items.push({ kind: 'const', value: 'pi', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'constant', 'π');
      idx++;
      continue;
    }
    if (w in GREEK_VOICE_MAP && w !== 'pi' && w !== 'pie') {
      const sym = GREEK_VOICE_MAP[w];
      items.push({ kind: 'var', value: sym, scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'constant', sym);
      idx++;
      continue;
    }
    if (GREEK_VARIABLE_SYMBOLS.has(piece.raw)) {
      items.push({ kind: 'var', value: piece.raw, scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'constant', piece.raw);
      idx++;
      continue;
    }
    if (w === 'e') {
      items.push({ kind: 'const', value: 'e', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'constant', 'e');
      idx++;
      continue;
    }

    // Grouping
    if (w === '(') {
      items.push({ kind: 'lparen', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'grouping', '(');
      idx++;
      continue;
    }
    if (w === ')') {
      items.push({ kind: 'rparen', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'grouping', ')');
      idx++;
      continue;
    }

    // Commands
    if (w === 'equals' || w === 'equal' || w === '=') {
      items.push({ kind: 'equals', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', '=');
      idx++;
      continue;
    }
    if (w === 'clear' || w === 'ac' || w === 'reset') {
      items.push({ kind: 'command', command: 'clear', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'clear');
      idx++;
      continue;
    }
    if (w === 'backspace' || w === 'delete' || w === 'undo') {
      items.push({ kind: 'command', command: 'backspace', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'backspace');
      idx++;
      continue;
    }
    if (w === '°' || ((w === 'degrees' || w === 'degree') && isValueToken(prevItem))) {
      items.push({ kind: 'postfix', value: '°', scientific: true, rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'operator', '°');
      idx++;
      continue;
    }
    if (w === 'degrees' || w === 'degree' || w === 'deg') {
      items.push({ kind: 'command', command: 'deg', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'DEG');
      idx++;
      continue;
    }
    if (w === 'radians' || w === 'radian' || w === 'rad') {
      items.push({ kind: 'command', command: 'rad', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'RAD');
      idx++;
      continue;
    }
    if (w === 'gradians' || w === 'gradian' || w === 'grad') {
      items.push({ kind: 'command', command: 'grad', rawTokens: [piece.raw] });
      markAccepted([piece.raw], 'command', 'GRAD');
      idx++;
      continue;
    }

    // STRICT FILTER: Everything else is irrelevant and ignored!
    markIgnored(piece.raw);
    idx++;
  }

  const structured = structureItems(items);
  const expression = structured.tokens.join('');
  const hasValidInput =
    structured.tokens.length > 0 || structured.command !== null || structured.graphAction !== null;

  return {
    rawTranscript: transcript,
    analysis,
    acceptedTokens,
    ignoredWords,
    expression,
    command: structured.command,
    graphAction: structured.graphAction,
    requiresScientific: structured.requiresScientific,
    hasValidInput,
    startsWithBinaryOp: structured.startsWithBinaryOp,
  };
}
