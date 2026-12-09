import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { differentiateAst } from '../engine/calculusEngine';
import {
  compileCurveAst,
  computeShadedIntegral,
  computeTangentInfo,
  CurveItem,
  CurveKind,
  evalCurveAt,
  findIntersectionsInRange,
  findRootsInRange,
  Point2D,
  sampleCartesian,
  sampleParametric,
  samplePolar,
} from '../engine/graphMath';
import { AngleMode, formatResult } from '../engine/mathEngine';

export interface GraphPanelProps {
  angleMode: AngleMode;
  curves: CurveItem[];
  onCurvesChange: React.Dispatch<React.SetStateAction<CurveItem[]>>;
  showDerivative: boolean;
  onToggleDerivative: (v: boolean) => void;
  showTangent: boolean;
  onToggleTangent: (v: boolean) => void;
  tangentX: number;
  onTangentXChange: (x: number) => void;
  showIntegral: boolean;
  onToggleIntegral: (v: boolean) => void;
  integralA: number;
  integralB: number;
  onIntegralBoundsChange: (a: number, b: number) => void;
  showFeatures: boolean;
  onToggleFeatures: (v: boolean) => void;
  activeCalcExpression: string;
}

const CURVE_COLORS = ['#4f8cff', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#38bdf8'];

const CURVE_PRESETS: Array<{ label: string; kind: CurveKind; expr: string; exprY?: string }> = [
  { label: 'sin(x)', kind: 'cartesian', expr: 'sin(x)' },
  { label: 'x² − 3', kind: 'cartesian', expr: 'x^2 - 3' },
  { label: 'x³ − 3x', kind: 'cartesian', expr: 'x^3 - 3*x' },
  { label: 'Gaussian', kind: 'cartesian', expr: '3*e^(-x^2/2)' },
  { label: 'Polar Rose', kind: 'polar', expr: '3*cos(4*θ)' },
  { label: 'Cardioid', kind: 'polar', expr: '2*(1 + cos(θ))' },
  { label: 'Spiral', kind: 'polar', expr: 'θ/3' },
  { label: 'Lissajous', kind: 'parametric', expr: '3*sin(3*t)', exprY: '3*cos(2*t)' },
];

interface Viewport {
  centerX: number;
  centerY: number;
  scale: number; // pixels per math unit
}

const DEFAULT_VIEW: Viewport = { centerX: 0, centerY: 0, scale: 48 };

function niceStep(rawStep: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  if (norm < 1.5) return 1 * pow;
  if (norm < 3.5) return 2 * pow;
  if (norm < 7.5) return 5 * pow;
  return 10 * pow;
}

export default function GraphPanel({
  angleMode,
  curves,
  onCurvesChange,
  showDerivative,
  onToggleDerivative,
  showTangent,
  onToggleTangent,
  tangentX,
  onTangentXChange,
  showIntegral,
  onToggleIntegral,
  integralA,
  integralB,
  onIntegralBoundsChange,
  showFeatures,
  onToggleFeatures,
  activeCalcExpression,
}: GraphPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [view, setView] = useState<Viewport>(DEFAULT_VIEW);
  const [newKind, setNewKind] = useState<CurveKind>('cartesian');
  const [newExpr, setNewExpr] = useState('');
  const [newExprY, setNewExprY] = useState('');
  const [hoverPoint, setHoverPoint] = useState<Point2D | null>(null);
  const [polarTurns, setPolarTurns] = useState(2); // 2π default (or 6π for spirals)

  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const primaryCartesian = useMemo(
    () => curves.find((c) => c.visible && c.kind === 'cartesian') ?? null,
    [curves]
  );

  const secondaryCartesian = useMemo(
    () => curves.find((c) => c.visible && c.kind === 'cartesian' && c.id !== primaryCartesian?.id) ?? null,
    [curves, primaryCartesian]
  );

  const primaryAst = useMemo(
    () => (primaryCartesian ? compileCurveAst(primaryCartesian.expr) : null),
    [primaryCartesian]
  );

  const secondaryAst = useMemo(
    () => (secondaryCartesian ? compileCurveAst(secondaryCartesian.expr) : null),
    [secondaryCartesian]
  );

  const hasVisiblePolar = useMemo(
    () => curves.some((c) => c.visible && c.kind === 'polar'),
    [curves]
  );

  const tangentInfo = useMemo(() => {
    if (!showTangent || !primaryAst) return null;
    return computeTangentInfo(primaryAst, tangentX, angleMode);
  }, [showTangent, primaryAst, tangentX, angleMode]);

  const integralValue = useMemo(() => {
    if (!showIntegral || !primaryAst) return null;
    return computeShadedIntegral(primaryAst, integralA, integralB, angleMode);
  }, [showIntegral, primaryAst, integralA, integralB, angleMode]);

  const featurePoints = useMemo(() => {
    if (!showFeatures || !primaryAst) {
      return { roots: [] as Point2D[], intersections: [] as Point2D[] };
    }
    const halfSpan = 340 / view.scale;
    const xMin = view.centerX - halfSpan;
    const xMax = view.centerX + halfSpan;
    const roots = findRootsInRange(primaryAst, xMin, xMax, angleMode);
    const intersections = secondaryAst
      ? findIntersectionsInRange(primaryAst, secondaryAst, xMin, xMax, angleMode)
      : [];
    return { roots, intersections };
  }, [showFeatures, primaryAst, secondaryAst, view, angleMode]);

  // Draw canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(260, Math.floor(rect.height));

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#090e18';
    ctx.fillRect(0, 0, width, height);

    const toScreenX = (mx: number) => width / 2 + (mx - view.centerX) * view.scale;
    const toScreenY = (my: number) => height / 2 - (my - view.centerY) * view.scale;
    const xMin = view.centerX - width / (2 * view.scale);
    const xMax = view.centerX + width / (2 * view.scale);
    const yMin = view.centerY - height / (2 * view.scale);
    const yMax = view.centerY + height / (2 * view.scale);

    const step = niceStep(65 / view.scale);

    // Cartesian Grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    const startX = Math.floor(xMin / step) * step;
    for (let x = startX; x <= xMax; x += step) {
      const sx = toScreenX(x);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    const startY = Math.floor(yMin / step) * step;
    for (let y = startY; y <= yMax; y += step) {
      const sy = toScreenY(y);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }

    // Optional Polar concentric rings & angle spokes when polar curve is visible
    if (hasVisiblePolar) {
      const ox = toScreenX(0);
      const oy = toScreenY(0);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      for (let r = step; r <= Math.max(Math.abs(xMax), Math.abs(xMin), Math.abs(yMax), Math.abs(yMin)) + step; r += step) {
        ctx.beginPath();
        ctx.arc(ox, oy, r * view.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      const rayMax = Math.max(width, height);
      for (let deg = 0; deg < 180; deg += 30) {
        const rad = (deg * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(ox - Math.cos(rad) * rayMax, oy + Math.sin(rad) * rayMax);
        ctx.lineTo(ox + Math.cos(rad) * rayMax, oy - Math.sin(rad) * rayMax);
        ctx.stroke();
      }
    }

    // Axes
    const axisX = toScreenY(0);
    const axisY = toScreenX(0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.4;
    if (axisX >= 0 && axisX <= height) {
      ctx.beginPath();
      ctx.moveTo(0, axisX);
      ctx.lineTo(width, axisX);
      ctx.stroke();
    }
    if (axisY >= 0 && axisY <= width) {
      ctx.beginPath();
      ctx.moveTo(axisY, 0);
      ctx.lineTo(axisY, height);
      ctx.stroke();
    }

    // Axis Tick Labels
    ctx.fillStyle = 'rgba(154, 167, 189, 0.8)';
    ctx.font = '11px "JetBrains Mono", monospace';
    for (let x = startX; x <= xMax; x += step) {
      if (Math.abs(x) < step * 0.05) continue;
      const sx = toScreenX(x);
      const labelY = Math.min(Math.max(axisX + 14, 14), height - 6);
      ctx.fillText(String(Number(x.toPrecision(4))), sx + 3, labelY);
    }
    for (let y = startY; y <= yMax; y += step) {
      if (Math.abs(y) < step * 0.05) continue;
      const sy = toScreenY(y);
      const labelX = Math.min(Math.max(axisY + 5, 6), width - 38);
      ctx.fillText(String(Number(y.toPrecision(4))), labelX, sy - 4);
    }

    // Shaded Definite Integral Area
    if (showIntegral && primaryAst) {
      const a = Math.min(integralA, integralB);
      const b = Math.max(integralA, integralB);
      if (b > a) {
        const samples = 180;
        const dx = (b - a) / samples;
        const y0Screen = toScreenY(0);
        ctx.beginPath();
        ctx.moveTo(toScreenX(a), y0Screen);
        for (let i = 0; i <= samples; i++) {
          const x = a + i * dx;
          const y = evalCurveAt(primaryAst, x, 'x', angleMode);
          if (y !== null) {
            ctx.lineTo(toScreenX(x), toScreenY(y));
          }
        }
        ctx.lineTo(toScreenX(b), y0Screen);
        ctx.closePath();
        ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Helper to draw sampled path
    const strokePoints = (pts: Array<Point2D | null>, color: string, lineWidth = 2.2, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (dashed) ctx.setLineDash([6, 5]);
      ctx.beginPath();
      let penDown = false;
      let prevSy = 0;
      for (const p of pts) {
        if (!p) {
          penDown = false;
          continue;
        }
        const sx = toScreenX(p.x);
        const sy = toScreenY(p.y);
        if (!penDown || Math.abs(sy - prevSy) > height * 0.9) {
          ctx.moveTo(sx, sy);
          penDown = true;
        } else {
          ctx.lineTo(sx, sy);
        }
        prevSy = sy;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Plot visible curves
    for (const c of curves) {
      if (!c.visible) continue;
      if (c.kind === 'cartesian') {
        const ast = compileCurveAst(c.expr);
        if (ast) {
          strokePoints(sampleCartesian(ast, xMin, xMax, 480, angleMode), c.color, 2.3);
        }
      } else if (c.kind === 'polar') {
        const ast = compileCurveAst(c.expr);
        if (ast) {
          strokePoints(samplePolar(ast, Math.PI * polarTurns, 560, angleMode), c.color, 2.2);
        }
      } else if (c.kind === 'parametric' && c.exprY) {
        const astX = compileCurveAst(c.expr);
        const astY = compileCurveAst(c.exprY);
        if (astX && astY) {
          const tEnd = angleMode === 'DEG' ? 360 : angleMode === 'GRAD' ? 400 : Math.PI * 2;
          strokePoints(sampleParametric(astX, astY, 0, tEnd, 520, angleMode), c.color, 2.2);
        }
      }
    }

    // Derivative Curve f'(x) overlay
    if (showDerivative && primaryAst) {
      try {
        const derivAst = differentiateAst(primaryAst, 'x');
        strokePoints(sampleCartesian(derivAst, xMin, xMax, 420, angleMode), '#a78bfa', 1.8, true);
      } catch {
        // Ignore if non-differentiable
      }
    }

    // Tangent Line at x0
    if (showTangent && tangentInfo) {
      const x0 = tangentX;
      const { y0, slope } = tangentInfo;
      const yLeft = y0 + slope * (xMin - x0);
      const yRight = y0 + slope * (xMax - x0);
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(toScreenX(xMin), toScreenY(yLeft));
      ctx.lineTo(toScreenX(xMax), toScreenY(yRight));
      ctx.stroke();
      ctx.restore();

      // Tangency dot
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(toScreenX(x0), toScreenY(y0), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090e18';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Roots & Intersections
    if (showFeatures) {
      for (const r of featurePoints.roots) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(toScreenX(r.x), toScreenY(r.y), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const hit of featurePoints.intersections) {
        ctx.fillStyle = '#f472b6';
        ctx.beginPath();
        ctx.arc(toScreenX(hit.x), toScreenY(hit.y), 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hover Crosshair + Curve Trace
    if (hoverPoint) {
      const sx = toScreenX(hoverPoint.x);
      const sy = toScreenY(hoverPoint.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
      ctx.restore();

      if (primaryAst) {
        const cy = evalCurveAt(primaryAst, hoverPoint.x, 'x', angleMode);
        if (cy !== null) {
          ctx.fillStyle = primaryCartesian?.color ?? '#4f8cff';
          ctx.beginPath();
          ctx.arc(sx, toScreenY(cy), 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }, [
    view,
    curves,
    angleMode,
    hasVisiblePolar,
    polarTurns,
    showDerivative,
    showTangent,
    tangentX,
    tangentInfo,
    showIntegral,
    integralA,
    integralB,
    primaryAst,
    primaryCartesian,
    showFeatures,
    featurePoints,
    hoverPoint,
  ]);

  const addCurve = (e: React.FormEvent) => {
    e.preventDefault();
    const expr = newExpr.trim();
    if (!expr) return;
    if (newKind === 'parametric' && !newExprY.trim()) return;
    const color = CURVE_COLORS[curves.length % CURVE_COLORS.length];
    onCurvesChange((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: newKind,
        expr,
        exprY: newKind === 'parametric' ? newExprY.trim() : undefined,
        color,
        visible: true,
      },
    ]);
    setNewExpr('');
    setNewExprY('');
  };

  const applyPreset = (preset: (typeof CURVE_PRESETS)[number]) => {
    const color = CURVE_COLORS[curves.length % CURVE_COLORS.length];
    if (preset.expr.includes('θ/')) setPolarTurns(6);
    onCurvesChange((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: preset.kind,
        expr: preset.expr,
        exprY: preset.exprY,
        color,
        visible: true,
        label: preset.label,
      },
    ]);
  };

  const plotActiveExpression = () => {
    const trimmed = activeCalcExpression.trim();
    if (!trimmed) return;
    const isPolar = trimmed.includes('θ');
    const color = CURVE_COLORS[curves.length % CURVE_COLORS.length];
    onCurvesChange((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: isPolar ? 'polar' : 'cartesian',
        expr: trimmed,
        color,
        visible: true,
      },
    ]);
  };

  const hoveredCurveY = useMemo(() => {
    if (!hoverPoint || !primaryAst) return null;
    return evalCurveAt(primaryAst, hoverPoint.x, 'x', angleMode);
  }, [hoverPoint, primaryAst, angleMode]);

  return (
    <section className="graph-card" aria-label="Curves and Graphical Operations">
      <div className="graph-toolbar">
        <div className="graph-title-group">
          <Compass size={17} />
          <div>
            <h2>Curves &amp; Graphical Studio</h2>
            <p className="graph-sub">
              Cartesian <code>y = f(x)</code>, Polar <code>r = f(θ)</code>, Parametric{' '}
              <code>(x(t), y(t))</code> &amp; live calculus overlays
            </p>
          </div>
        </div>

        <div className="graph-view-actions">
          {activeCalcExpression.trim() && (
            <button
              type="button"
              className="pill-btn active-pill"
              onClick={plotActiveExpression}
              title="Plot current calculator expression"
            >
              <Sparkles size={14} />
              <span>Plot &ldquo;{activeCalcExpression}&rdquo;</span>
            </button>
          )}
          <button
            type="button"
            className="pill-btn"
            onClick={() => setView((v) => ({ ...v, scale: Math.min(220, v.scale * 1.25) }))}
            title="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={() => setView((v) => ({ ...v, scale: Math.max(12, v.scale / 1.25) }))}
            title="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={() => setView(DEFAULT_VIEW)}
            title="Reset graph view"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Add Curve Form + Presets */}
      <div className="curve-builder">
        <form className="curve-form" onSubmit={addCurve}>
          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as CurveKind)}
            aria-label="Curve type"
          >
            <option value="cartesian">y = f(x)</option>
            <option value="polar">r = f(θ)</option>
            <option value="parametric">x(t), y(t)</option>
          </select>

          <input
            type="text"
            value={newExpr}
            onChange={(e) => setNewExpr(e.target.value)}
            placeholder={
              newKind === 'cartesian'
                ? 'e.g. x^2 - 3 or sin(x)'
                : newKind === 'polar'
                  ? 'e.g. 3*cos(4*θ) or 2*(1+cos(θ))'
                  : 'x(t) e.g. 3*sin(3*t)'
            }
            aria-label="Curve expression"
          />

          {newKind === 'parametric' && (
            <input
              type="text"
              value={newExprY}
              onChange={(e) => setNewExprY(e.target.value)}
              placeholder="y(t) e.g. 3*cos(2*t)"
              aria-label="Parametric y(t) expression"
            />
          )}

          <button type="submit" className="send-btn">
            <Plus size={14} />
            <span>Add Curve</span>
          </button>
        </form>

        <div className="preset-strip">
          <span className="sample-label">Curves:</span>
          {CURVE_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="sample-chip"
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas + Side Controls */}
      <div className="graph-workspace">
        <div className="canvas-wrap">
          <canvas
            ref={canvasRef}
            className="graph-canvas"
            onMouseDown={(e) => {
              dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
            }}
            onMouseMove={(e) => {
              const canvas = canvasRef.current;
              if (!canvas) return;
              const rect = canvas.getBoundingClientRect();
              if (dragRef.current.active) {
                const dx = e.clientX - dragRef.current.lastX;
                const dy = e.clientY - dragRef.current.lastY;
                dragRef.current.lastX = e.clientX;
                dragRef.current.lastY = e.clientY;
                setView((v) => ({
                  ...v,
                  centerX: v.centerX - dx / v.scale,
                  centerY: v.centerY + dy / v.scale,
                }));
              }
              const mx = view.centerX + (e.clientX - rect.left - rect.width / 2) / view.scale;
              const my = view.centerY - (e.clientY - rect.top - rect.height / 2) / view.scale;
              setHoverPoint({ x: mx, y: my });
            }}
            onMouseUp={() => {
              dragRef.current.active = false;
            }}
            onMouseLeave={() => {
              dragRef.current.active = false;
              setHoverPoint(null);
            }}
            onWheel={(e) => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.12 : 0.89;
              setView((v) => ({
                ...v,
                scale: Math.min(240, Math.max(10, v.scale * factor)),
              }));
            }}
          />

          <div className="canvas-hud">
            <span>
              {hoverPoint
                ? `Cursor: (${hoverPoint.x.toFixed(2)}, ${hoverPoint.y.toFixed(2)})`
                : 'Drag to pan · Scroll to zoom'}
            </span>
            {hoverPoint && hoveredCurveY !== null && primaryCartesian && (
              <span className="hud-trace">
                f({hoverPoint.x.toFixed(2)}) = {formatResult(hoveredCurveY)}
              </span>
            )}
          </div>
        </div>

        <div className="graph-sidebar">
          <div className="graph-box">
            <h3>Active Curves ({curves.length})</h3>
            {curves.length === 0 ? (
              <p className="graph-muted">Add an expression or pick a preset curve.</p>
            ) : (
              <ul className="curve-list">
                {curves.map((c) => (
                  <li key={c.id} className="curve-row">
                    <span className="curve-dot" style={{ background: c.color }} />
                    <span className="curve-expr mono" title={c.expr}>
                      {c.kind === 'cartesian'
                        ? `y = ${c.expr}`
                        : c.kind === 'polar'
                          ? `r = ${c.expr}`
                          : `(${c.expr}, ${c.exprY})`}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        onCurvesChange((prev) =>
                          prev.map((item) =>
                            item.id === c.id ? { ...item, visible: !item.visible } : item
                          )
                        )
                      }
                      title={c.visible ? 'Hide curve' : 'Show curve'}
                    >
                      {c.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onCurvesChange((prev) => prev.filter((item) => item.id !== c.id))}
                      title="Delete curve"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {hasVisiblePolar && (
              <label className="graph-slider-row">
                <span>Polar θ range: 0 → {polarTurns}π</span>
                <input
                  type="range"
                  min={2}
                  max={10}
                  step={2}
                  value={polarTurns}
                  onChange={(e) => setPolarTurns(Number(e.target.value))}
                />
              </label>
            )}
          </div>

          <div className="graph-box">
            <h3>Graphical Operations</h3>

            <label className="graph-check">
              <input
                type="checkbox"
                checked={showDerivative}
                onChange={(e) => onToggleDerivative(e.target.checked)}
              />
              <span>Plot Derivative Curve f&prime;(x)</span>
            </label>

            <label className="graph-check">
              <input
                type="checkbox"
                checked={showTangent}
                onChange={(e) => onToggleTangent(e.target.checked)}
              />
              <span>Tangent Line at x₀</span>
            </label>

            {showTangent && (
              <div className="graph-op-detail">
                <div className="graph-slider-row">
                  <span>x₀ = {tangentX.toFixed(2)}</span>
                  <input
                    type="range"
                    min={-6}
                    max={6}
                    step={0.1}
                    value={tangentX}
                    onChange={(e) => onTangentXChange(Number(e.target.value))}
                  />
                </div>
                {tangentInfo && (
                  <div className="graph-readout mono">
                    <div>f({tangentX.toFixed(2)}) = {formatResult(tangentInfo.y0)}</div>
                    <div>Slope f&prime;(x₀) = {formatResult(tangentInfo.slope)}</div>
                    <div>f&prime;(x) = {tangentInfo.derivFormula}</div>
                  </div>
                )}
              </div>
            )}

            <label className="graph-check">
              <input
                type="checkbox"
                checked={showIntegral}
                onChange={(e) => onToggleIntegral(e.target.checked)}
              />
              <span>Shade Definite Integral ∫ₐᵇ f(x) dx</span>
            </label>

            {showIntegral && (
              <div className="graph-op-detail">
                <div className="bounds-row">
                  <label>
                    <span>a</span>
                    <input
                      type="number"
                      step="0.5"
                      value={integralA}
                      onChange={(e) => onIntegralBoundsChange(Number(e.target.value), integralB)}
                    />
                  </label>
                  <label>
                    <span>b</span>
                    <input
                      type="number"
                      step="0.5"
                      value={integralB}
                      onChange={(e) => onIntegralBoundsChange(integralA, Number(e.target.value))}
                    />
                  </label>
                </div>
                {integralValue !== null && (
                  <div className="graph-readout mono">
                    ∫ f(x) dx = {formatResult(integralValue)}
                  </div>
                )}
              </div>
            )}

            <label className="graph-check">
              <input
                type="checkbox"
                checked={showFeatures}
                onChange={(e) => onToggleFeatures(e.target.checked)}
              />
              <span>Mark Roots &amp; Intersections</span>
            </label>

            {showFeatures && (
              <div className="graph-readout mono">
                <div>
                  Roots ({featurePoints.roots.length}):{' '}
                  {featurePoints.roots.length > 0
                    ? featurePoints.roots.map((r) => r.x.toFixed(2)).join(', ')
                    : 'none in view'}
                </div>
                {secondaryCartesian && (
                  <div>
                    Hits ({featurePoints.intersections.length}):{' '}
                    {featurePoints.intersections.length > 0
                      ? featurePoints.intersections.map((p) => `(${p.x}, ${p.y})`).join(', ')
                      : 'none in view'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
