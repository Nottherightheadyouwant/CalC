import { describe, expect, it } from 'vitest';
import {
  compileCurveAst,
  computeShadedIntegral,
  computeTangentInfo,
  findIntersectionsInRange,
  findRootsInRange,
  sampleParametric,
  samplePolar,
} from '../graphMath';
import { AngleMode, evaluateExpression } from '../mathEngine';
import { parseVoiceInput } from '../voiceParser';

function evalFormatted(expr: string, angle: AngleMode = 'DEG'): string {
  const res = evaluateExpression(expr, angle);
  if (!res.ok) {
    throw new Error(`Expected valid evaluation for "${expr}", got: ${res.error}`);
  }
  return res.formatted;
}

describe('mathEngine', () => {
  it('evaluates normal arithmetic with operator precedence', () => {
    expect(evaluateExpression('25 + 4 × 3')).toEqual({ ok: true, value: 37, formatted: '37' });
    expect(evaluateExpression('144 ÷ 12 - 2')).toEqual({ ok: true, value: 10, formatted: '10' });
    expect(evaluateExpression('20% × 250')).toEqual({ ok: true, value: 50, formatted: '50' });
    expect(evalFormatted('0.1 + 0.2')).toBe('0.3');
  });

  it('evaluates scientific expressions in DEG and RAD', () => {
    expect(evalFormatted('sin(30) + cos(60)', 'DEG')).toBe('1');
    expect(evalFormatted('tan(45)', 'DEG')).toBe('1');
    expect(evalFormatted('sin(π÷2)', 'RAD')).toBe('1');
    expect(evalFormatted('√(81) + ∛(27)')).toBe('12');
    expect(evalFormatted('log(1000) + ln(e)')).toBe('4');
    expect(evalFormatted('5!')).toBe('120');
    expect(evalFormatted('2^10')).toBe('1024');
  });

  it('returns clear errors on invalid math', () => {
    expect(evaluateExpression('10 ÷ 0').ok).toBe(false);
    expect(evaluateExpression('√(-4)').ok).toBe(false);
  });
});

describe('voiceParser strict filtering', () => {
  it('converts spoken number words and basic operations', () => {
    const parsed = parseVoiceInput('twenty five times four');
    expect(parsed.expression).toBe('25×4');
    expect(parsed.ignoredWords).toEqual([]);
    expect(evalFormatted(parsed.expression)).toBe('100');
  });

  it('strips irrelevant filler words and keeps only amounts & math terms', () => {
    const parsed = parseVoiceInput('um please divide one hundred forty four by twelve thank you');
    expect(parsed.expression).toBe('144÷12');
    expect(parsed.ignoredWords).toEqual(['um', 'please', 'thank', 'you']);
    expect(evalFormatted(parsed.expression)).toBe('12');
  });

  it('strictly rejects speech with no amounts or math terms', () => {
    const parsed = parseVoiceInput('hello how is the weather outside today');
    expect(parsed.hasValidInput).toBe(false);
    expect(parsed.expression).toBe('');
    expect(parsed.acceptedTokens).toEqual([]);
    expect(parsed.ignoredWords).toEqual([
      'hello',
      'how',
      'is',
      'the',
      'weather',
      'outside',
      'today',
    ]);
  });

  it('supports prefix verbs like divide/multiply/add/subtract', () => {
    expect(parseVoiceInput('multiply 6 by 7').expression).toBe('6×7');
    expect(parseVoiceInput('add 15 and 25').expression).toBe('15+25');
    expect(parseVoiceInput('subtract 4 from 10').expression).toBe('10-4');
  });

  it('handles scientific voice phrases and auto-closes function arguments', () => {
    const rootExpr = parseVoiceInput('calculate square root of eighty one plus nineteen');
    expect(rootExpr.requiresScientific).toBe(true);
    expect(rootExpr.expression).toBe('√(81)+19');
    expect(evalFormatted(rootExpr.expression)).toBe('28');

    const trigExpr = parseVoiceInput('what is sine of 30 plus cosine of 60');
    expect(trigExpr.requiresScientific).toBe(true);
    expect(trigExpr.expression).toBe('sin(30)+cos(60)');
    expect(evalFormatted(trigExpr.expression, 'DEG')).toBe('1');

    const powExpr = parseVoiceInput('two to the power of eight');
    expect(powExpr.expression).toBe('2^8');
    expect(evalFormatted(powExpr.expression)).toBe('256');
  });

  it('handles decimals, percentages, and voice control commands', () => {
    expect(parseVoiceInput('three point one four times two').expression).toBe('3.14×2');
    const pct = parseVoiceInput('hey tell me twenty percent of two hundred fifty');
    expect(pct.expression).toBe('20%×250');
    expect(evalFormatted(pct.expression)).toBe('50');

    expect(parseVoiceInput('please clear all').command).toBe('clear');
    expect(parseVoiceInput('switch to scientific mode').command).toBe('mode_scientific');
  });
});

describe('exponents, differentiation, and integration', () => {
  it('evaluates exponents and nth roots', () => {
    expect(evalFormatted('e^0')).toBe('1');
    expect(evalFormatted('10^3')).toBe('1000');
    expect(evalFormatted('nthroot(4, 16)')).toBe('2');
    expect(Number(evalFormatted('exp(1)'))).toBeCloseTo(Math.E, 8);
  });

  it('computes symbolic and point derivatives', () => {
    expect(evalFormatted('diff(x^3 + 2x^2 - 5x + 7)')).toBe('3x^2 + 4x - 5');
    expect(evalFormatted('diff(sin(x))')).toBe('cos(x)');
    expect(evalFormatted('diff(ln(x))')).toBe('1/x');
    expect(evalFormatted('diff(x^3, 2)')).toBe('12');
    expect(evalFormatted('diff(sin(x), 0)', 'RAD')).toBe('1');
  });

  it('computes indefinite and definite integrals', () => {
    expect(evalFormatted('int(3x^2 + 4x)')).toBe('x^3 + 2x^2 + C');
    expect(evalFormatted('int(sin(x))')).toBe('-cos(x) + C');
    expect(evalFormatted('int(1/x)')).toBe('ln(abs(x)) + C');
    expect(evalFormatted('int(x^2, 0, 3)')).toBe('9');
    expect(evalFormatted('int(sin(x), 0, π)', 'RAD')).toBe('2');
  });

  it('parses voice commands for differentiation, integration, and exponents with strict filtering', () => {
    const diffSym = parseVoiceInput('differentiate x cubed plus two x');
    expect(diffSym.requiresScientific).toBe(true);
    expect(diffSym.expression).toBe('diff(x³+2x)');
    expect(evalFormatted(diffSym.expression)).toBe('3x^2 + 2');

    const diffPt = parseVoiceInput('please find the derivative of x squared at x equals 4');
    expect(diffPt.ignoredWords).toEqual(['please', 'find', 'the']);
    expect(diffPt.expression).toBe('diff(x², 4)');
    expect(evalFormatted(diffPt.expression)).toBe('8');

    const defInt = parseVoiceInput('integrate x squared from 0 to 3');
    expect(defInt.expression).toBe('int(x², 0, 3)');
    expect(evalFormatted(defInt.expression)).toBe('9');

    const indefInt = parseVoiceInput('integral of sine of x dx');
    expect(indefInt.expression).toBe('int(sin(x))');
    expect(evalFormatted(indefInt.expression)).toBe('-cos(x) + C');

    const powVoice = parseVoiceInput('two to the fourth power');
    expect(powVoice.expression).toBe('2^4');
    expect(evalFormatted(powVoice.expression)).toBe('16');

    const expVoice = parseVoiceInput('e to the x');
    expect(expVoice.expression).toBe('e^x');
  });
});

describe('greek alphabets in algebraic & calculus expressions', () => {
  it('simplifies algebraic expressions with Greek letters and x', () => {
    expect(evalFormatted('2α + 3α')).toBe('5α');
    expect(evalFormatted('2α + 3β + 4α - β')).toBe('6α + 2β');
    expect(evalFormatted('α + α - 2α')).toBe('0');
    expect(evalFormatted('(2θ) × (3θ)')).toBe('6θ^2');
    expect(evalFormatted('2x + 3x - x')).toBe('4x');
    expect(evalFormatted('Δ + 2Δ + Ω')).toBe('3Δ + Ω');
  });

  it('supports differentiation and integration with Greek variables & coefficients', () => {
    expect(evalFormatted('diff(sin(θ))')).toBe('cos(θ)');
    expect(evalFormatted('diff(α×x^2 + β×x)')).toBe('2αx + β');
    expect(evalFormatted('int(θ^2)')).toBe('θ^3/3 + C');
    expect(evalFormatted('int(θ^2, 0, 3)')).toBe('9');
  });

  it('parses spoken Greek letters in algebraic and calculus voice phrases while filtering filler', () => {
    const alg = parseVoiceInput('um please calculate two alpha plus three alpha thank you');
    expect(alg.requiresScientific).toBe(true);
    expect(alg.ignoredWords).toEqual(['um', 'please', 'calculate', 'thank', 'you']);
    expect(alg.expression).toBe('2α+3α');
    expect(evalFormatted(alg.expression)).toBe('5α');

    const greekCalc = parseVoiceInput('differentiate sine of theta');
    expect(greekCalc.expression).toBe('diff(sin(θ))');
    expect(evalFormatted(greekCalc.expression)).toBe('cos(θ)');

    const greekInt = parseVoiceInput('integrate lambda squared from 0 to 3');
    expect(greekInt.expression).toBe('int(λ², 0, 3)');
    expect(evalFormatted(greekInt.expression)).toBe('9');

    const xAlg = parseVoiceInput('two x plus three x');
    expect(xAlg.expression).toBe('2x+3x');
    expect(evalFormatted(xAlg.expression)).toBe('5x');

    const capGreek = parseVoiceInput('capital delta plus two capital delta');
    expect(capGreek.expression).toBe('Δ+2Δ');
    expect(evalFormatted(capGreek.expression)).toBe('3Δ');
  });
});

describe('angles, curves, and graphical operations', () => {
  it('supports GRAD mode, degree suffix, DMS, and angle/coordinate conversions', () => {
    expect(evalFormatted('sin(100)', 'GRAD')).toBe('1');
    expect(evalFormatted('cos(200)', 'GRAD')).toBe('-1');
    expect(evalFormatted('sin(30°)', 'RAD')).toBe('0.5');
    expect(evalFormatted('sin(30°)', 'GRAD')).toBe('0.5');
    expect(Number(evalFormatted('deg2rad(180)'))).toBeCloseTo(Math.PI, 8);
    expect(evalFormatted('rad2deg(π)')).toBe('180');
    expect(evalFormatted('deg2grad(90)')).toBe('100');
    expect(evalFormatted('grad2deg(200)')).toBe('180');
    expect(evalFormatted('dms(45.5083333333)')).toBe('45° 30\' 30"');
    expect(Number(evalFormatted('deg(45, 30, 30)'))).toBeCloseTo(45.50833333, 6);
    expect(evalFormatted('atan2(1, 1)', 'DEG')).toBe('45');
    expect(evalFormatted('hypot(3, 4)')).toBe('5');
  });

  it('computes polar/parametric samples, roots, intersections, tangent, and shaded integral', () => {
    const parabAst = compileCurveAst('x^2 - 4');
    const lineAst = compileCurveAst('x + 2');
    const cubicAst = compileCurveAst('x^3');
    expect(parabAst && lineAst && cubicAst).toBeTruthy();

    const roots = findRootsInRange(parabAst!, -5, 5, 'RAD');
    expect(roots.map((r) => Math.round(r.x))).toEqual([-2, 2]);

    const hits = findIntersectionsInRange(compileCurveAst('x^2')!, lineAst!, -4, 4, 'RAD');
    expect(hits.map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([
      [-1, 1],
      [2, 4],
    ]);

    const tangent = computeTangentInfo(cubicAst!, 2, 'RAD');
    expect(tangent).toEqual({ y0: 8, slope: 12, derivFormula: '3x^2' });

    const area = computeShadedIntegral(compileCurveAst('x^2')!, 0, 3, 'RAD');
    expect(area).toBe(9);

    const polarPts = samplePolar(compileCurveAst('2')!, Math.PI * 2, 8, 'RAD');
    expect(polarPts[0]!.x).toBeCloseTo(2, 6);
    expect(polarPts[0]!.y).toBeCloseTo(0, 6);

    const paramPts = sampleParametric(
      compileCurveAst('3*cos(t)')!,
      compileCurveAst('3*sin(t)')!,
      0,
      Math.PI * 2,
      8,
      'RAD'
    );
    expect(paramPts[0]!.x).toBeCloseTo(3, 6);
    expect(paramPts[0]!.y).toBeCloseTo(0, 6);
  });

  it('parses angle and graphical voice commands with strict filtering', () => {
    const degToRad = parseVoiceInput('convert 180 degrees to radians');
    expect(degToRad.ignoredWords).toEqual(['convert']);
    expect(degToRad.expression).toBe('deg2rad(180)');
    expect(Number(evalFormatted(degToRad.expression))).toBeCloseTo(Math.PI, 8);

    const sinDeg = parseVoiceInput('sine of 30 degrees');
    expect(sinDeg.expression).toBe('sin(30°)');
    expect(evalFormatted(sinDeg.expression, 'RAD')).toBe('0.5');

    expect(parseVoiceInput('gradian mode').command).toBe('grad');

    const plotCmd = parseVoiceInput('um please plot x squared minus 3 thank you');
    expect(plotCmd.ignoredWords).toEqual(['um', 'please', 'thank', 'you']);
    expect(plotCmd.graphAction).toEqual({ action: 'plot_cartesian', expression: 'x²-3' });

    const polarCmd = parseVoiceInput('polar curve 3 cosine 4 theta');
    expect(polarCmd.graphAction).toEqual({ action: 'plot_polar', expression: '3cos(4θ)' });

    const tangentCmd = parseVoiceInput('show tangent at 2');
    expect(tangentCmd.graphAction).toEqual({ action: 'show_tangent', point: '2' });

    const integralCmd = parseVoiceInput('shade integral from 0 to 3');
    expect(integralCmd.graphAction).toEqual({ action: 'shade_integral', from: '0', to: '3' });
  });
});
