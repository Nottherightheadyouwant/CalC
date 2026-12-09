import {
  AstNode,
  definiteIntegral,
  derivativeAt,
  differentiateAst,
  evalAst,
  formatAst,
  parseAst,
} from './calculusEngine';
import type { AngleMode } from './mathEngine';

export type CurveKind = 'cartesian' | 'polar' | 'parametric';

export interface CurveItem {
  id: string;
  kind: CurveKind;
  expr: string;
  exprY?: string; // used for parametric (x(t), y(t))
  color: string;
  visible: boolean;
  label?: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export function compileCurveAst(expr: string): AstNode | null {
  try {
    return parseAst(expr);
  } catch {
    return null;
  }
}

export function evalCurveAt(
  ast: AstNode,
  v: number,
  varName: string,
  angleMode: AngleMode
): number | null {
  try {
    const val = evalAst(ast, v, angleMode, varName);
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

export function sampleCartesian(
  ast: AstNode,
  xMin: number,
  xMax: number,
  samples: number,
  angleMode: AngleMode
): Array<Point2D | null> {
  const pts: Array<Point2D | null> = [];
  const step = (xMax - xMin) / samples;
  for (let i = 0; i <= samples; i++) {
    const x = xMin + i * step;
    const y = evalCurveAt(ast, x, 'x', angleMode);
    pts.push(y === null || Math.abs(y) > 1e6 ? null : { x, y });
  }
  return pts;
}

export function samplePolar(
  ast: AstNode,
  thetaMax: number,
  samples: number,
  angleMode: AngleMode
): Array<Point2D | null> {
  const pts: Array<Point2D | null> = [];
  const step = thetaMax / samples;
  for (let i = 0; i <= samples; i++) {
    const theta = i * step;
    const thetaArg =
      angleMode === 'DEG' ? (theta * 180) / Math.PI : angleMode === 'GRAD' ? (theta * 200) / Math.PI : theta;
    const r = evalCurveAt(ast, thetaArg, 'θ', angleMode);
    if (r === null || Math.abs(r) > 1e5) {
      pts.push(null);
    } else {
      pts.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
    }
  }
  return pts;
}

export function sampleParametric(
  astX: AstNode,
  astY: AstNode,
  tMin: number,
  tMax: number,
  samples: number,
  angleMode: AngleMode
): Array<Point2D | null> {
  const pts: Array<Point2D | null> = [];
  const step = (tMax - tMin) / samples;
  for (let i = 0; i <= samples; i++) {
    const t = tMin + i * step;
    const x = evalCurveAt(astX, t, 't', angleMode);
    const y = evalCurveAt(astY, t, 't', angleMode);
    if (x === null || y === null || Math.abs(x) > 1e5 || Math.abs(y) > 1e5) {
      pts.push(null);
    } else {
      pts.push({ x, y });
    }
  }
  return pts;
}

function bisectRoot(fn: (x: number) => number | null, a: number, b: number): number | null {
  let fa = fn(a);
  let fb = fn(b);
  if (fa === null || fb === null) return null;
  if (Math.abs(fa) < 1e-10) return a;
  if (Math.abs(fb) < 1e-10) return b;
  if (fa * fb > 0) return null;

  let lo = a;
  let hi = b;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const fm = fn(mid);
    if (fm === null) return null;
    if (Math.abs(fm) < 1e-10) return mid;
    if (fa * fm <= 0) {
      hi = mid;
      fb = fm;
    } else {
      lo = mid;
      fa = fm;
    }
  }
  return (lo + hi) / 2;
}

export function findRootsInRange(
  ast: AstNode,
  xMin: number,
  xMax: number,
  angleMode: AngleMode,
  steps = 240
): Point2D[] {
  const fn = (x: number) => evalCurveAt(ast, x, 'x', angleMode);
  const roots: Point2D[] = [];
  const dx = (xMax - xMin) / steps;
  for (let i = 0; i < steps; i++) {
    const a = xMin + i * dx;
    const b = a + dx;
    const fa = fn(a);
    const fb = fn(b);
    if (fa === null || fb === null) continue;
    if (Math.abs(fa) < 1e-7) {
      if (roots.every((r) => Math.abs(r.x - a) > dx)) {
        roots.push({ x: Number(a.toFixed(6)), y: 0 });
      }
      continue;
    }
    if (fa * fb < 0 && Math.abs(fa - fb) < 50) {
      const root = bisectRoot(fn, a, b);
      if (root !== null && roots.every((r) => Math.abs(r.x - root) > 1e-3)) {
        roots.push({ x: Number(root.toFixed(6)), y: 0 });
      }
    }
  }
  return roots.slice(0, 12);
}

export function findIntersectionsInRange(
  astA: AstNode,
  astB: AstNode,
  xMin: number,
  xMax: number,
  angleMode: AngleMode,
  steps = 240
): Point2D[] {
  const diffFn = (x: number): number | null => {
    const ya = evalCurveAt(astA, x, 'x', angleMode);
    const yb = evalCurveAt(astB, x, 'x', angleMode);
    return ya !== null && yb !== null ? ya - yb : null;
  };
  const intersections: Point2D[] = [];
  const dx = (xMax - xMin) / steps;
  for (let i = 0; i < steps; i++) {
    const a = xMin + i * dx;
    const b = a + dx;
    const da = diffFn(a);
    const db = diffFn(b);
    if (da === null || db === null) continue;
    if (da * db <= 0 && Math.abs(da - db) < 50) {
      const xHit = bisectRoot(diffFn, a, b);
      if (xHit !== null && intersections.every((p) => Math.abs(p.x - xHit) > 1e-3)) {
        const yHit = evalCurveAt(astA, xHit, 'x', angleMode);
        if (yHit !== null) {
          intersections.push({
            x: Number(xHit.toFixed(4)),
            y: Number(yHit.toFixed(4)),
          });
        }
      }
    }
  }
  return intersections.slice(0, 10);
}

export function computeTangentInfo(
  ast: AstNode,
  x0: number,
  angleMode: AngleMode
): { y0: number; slope: number; derivFormula: string } | null {
  try {
    const y0 = evalAst(ast, x0, angleMode, 'x');
    if (!Number.isFinite(y0)) return null;
    const slope = derivativeAt(ast, x0, angleMode, 'x');
    const derivFormula = formatAst(differentiateAst(ast, 'x'));
    return { y0, slope, derivFormula };
  } catch {
    return null;
  }
}

export function computeShadedIntegral(
  ast: AstNode,
  a: number,
  b: number,
  angleMode: AngleMode
): number | null {
  try {
    return definiteIntegral(ast, a, b, angleMode, 'x');
  } catch {
    return null;
  }
}
