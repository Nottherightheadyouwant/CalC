import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Compass,
  Delete,
  Filter,
  FlaskConical,
  History,
  LineChart,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import GraphPanel from './components/GraphPanel';
import { CurveItem } from './engine/graphMath';
import { AngleMode, evaluateExpression } from './engine/mathEngine';
import { GREEK_ALPHABET, MATH_UPPERCASE_GREEK } from './engine/greekAlphabet';
import { CalculatorMode, parseVoiceInput, VoiceParseResult } from './engine/voiceParser';
import { speakText, useSpeechRecognition } from './hooks/useSpeechRecognition';

interface HistoryEntry {
  id: string;
  expression: string;
  result: string;
  mode: CalculatorMode;
  viaVoice: boolean;
}

interface FilterBanner {
  type: 'accepted' | 'rejected' | 'info';
  message: string;
}

const SAMPLE_VOICE_PHRASES: Array<{ label: string; phrase: string; note: string }> = [
  {
    label: 'Plot x²−3',
    phrase: 'plot x squared minus 3',
    note: 'Graphs curve',
  },
  {
    label: 'Polar Rose',
    phrase: 'polar curve 3 cosine 4 theta',
    note: 'Polar r = f(θ)',
  },
  {
    label: '180° → rad',
    phrase: '180 degrees to radians',
    note: 'Angle conversion',
  },
  {
    label: '2α + 3α',
    phrase: 'two alpha plus three alpha',
    note: 'Greek algebra',
  },
  {
    label: 'd/dx(sin θ)',
    phrase: 'differentiate sine of theta',
    note: 'Greek calculus',
  },
  {
    label: '∫x² dx [0,3]',
    phrase: 'integrate x squared from 0 to 3',
    note: 'Definite integral',
  },
  {
    label: 'Filtered divide',
    phrase: 'um please divide one hundred forty four by twelve thank you',
    note: 'Strips filler words',
  },
  {
    label: 'Non-math test',
    phrase: 'hello how is the weather outside today',
    note: 'Strictly rejected',
  },
];

const VOICE_VOCABULARY = [
  {
    group: 'Amounts & Numbers',
    items: '0–9, decimals ("three point one four"), "twenty five", "hundred", "thousand", "million", "pi", "e"',
  },
  {
    group: 'Normal Operations',
    items: '"plus", "add", "minus", "subtract", "negative", "times", "multiply", "divide", "divided by", "over", "percent", "percent of"',
  },
  {
    group: 'Angles & Conversions',
    items: '"30 degrees", "180 degrees to radians", "pi radians to degrees", "degrees", "radians", "gradians"',
  },
  {
    group: 'Curves & Graphical Ops',
    items: '"plot x squared minus 3", "polar curve 3 cosine 4 theta", "show tangent at 1", "shade integral from 0 to 3", "open graph", "clear graph"',
  },
  {
    group: 'Exponents & Roots',
    items: '"squared", "cubed", "power", "to the power of", "to the fourth power", "exponential of", "e to the x", "root", "square root of", "cube root of"',
  },
  {
    group: 'Differentiation & Integration',
    items: '"differentiate x cubed plus 2 x", "derivative of sine of x at 0", "d by dx of ...", "integrate x squared", "integral of x squared from 0 to 3"',
  },
  {
    group: 'Greek Alphabet & Algebra',
    items: '"alpha", "beta", "gamma", "delta", "theta", "lambda", "mu", "sigma", "phi", "omega" (all 24 Greek letters + "capital delta/sigma/omega"), plus variable "x"',
  },
  {
    group: 'Scientific Functions',
    items: '"sine", "cosine", "tangent", "arcsin", "arccos", "arctan", "log", "natural log", "factorial", "absolute value", "mod"',
  },
  {
    group: 'Controls & Grouping',
    items: '"open parenthesis", "close bracket", "equals", "clear", "all clear", "backspace", "undo", "normal mode", "scientific mode"',
  },
];

export default function App() {
  const [mode, setMode] = useState<CalculatorMode>('normal');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [justEvaluated, setJustEvaluated] = useState(false);

  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [autoSwitchScientific, setAutoSwitchScientific] = useState(true);
  const [voicePhrase, setVoicePhrase] = useState('');
  const [lastParse, setLastParse] = useState<VoiceParseResult | null>(null);
  const [filterBanner, setFilterBanner] = useState<FilterBanner | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showGuide, setShowGuide] = useState(false);
  const [showGreek, setShowGreek] = useState(false);
  const [showAngles, setShowAngles] = useState(false);
  const [showGraph, setShowGraph] = useState(false);

  const [curves, setCurves] = useState<CurveItem[]>([
    { id: 'init-1', kind: 'cartesian', expr: 'x^2 - 3', color: '#4f8cff', visible: true },
  ]);
  const [showDerivativeCurve, setShowDerivativeCurve] = useState(false);
  const [showTangentLine, setShowTangentLine] = useState(false);
  const [tangentX, setTangentX] = useState(1);
  const [showShadedIntegral, setShowShadedIntegral] = useState(false);
  const [integralA, setIntegralA] = useState(0);
  const [integralB, setIntegralB] = useState(2);
  const [showGraphFeatures, setShowGraphFeatures] = useState(true);

  const phraseInputRef = useRef<HTMLInputElement | null>(null);

  const stateRef = useRef({
    mode,
    angleMode,
    expression,
    result,
    justEvaluated,
    speakEnabled,
    autoSwitchScientific,
  });
  stateRef.current = {
    mode,
    angleMode,
    expression,
    result,
    justEvaluated,
    speakEnabled,
    autoSwitchScientific,
  };

  const pushHistory = useCallback(
    (expr: string, res: string, calcMode: CalculatorMode, viaVoice: boolean) => {
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          expression: expr,
          result: res,
          mode: calcMode,
          viaVoice,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const evaluateCurrent = useCallback(
    (exprToEval?: string, overrideAngle?: AngleMode, viaVoice = false) => {
      const targetExpr = (exprToEval ?? stateRef.current.expression).trim();
      const targetAngle = overrideAngle ?? stateRef.current.angleMode;
      const currentMode = stateRef.current.mode;

      if (!targetExpr) return;

      const evalRes = evaluateExpression(targetExpr, targetAngle);
      if (evalRes.ok) {
        setResult(evalRes.formatted);
        setError(null);
        setJustEvaluated(true);
        pushHistory(targetExpr, evalRes.formatted, currentMode, viaVoice);
        if (stateRef.current.speakEnabled) {
          speakText(evalRes.formatted);
        }
      } else {
        setError(evalRes.error);
      }
    },
    [pushHistory]
  );

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed) return;

      const s = stateRef.current;
      const parsed = parseVoiceInput(trimmed, s.mode);
      setLastParse(parsed);

      if (!parsed.hasValidInput) {
        setFilterBanner({
          type: 'rejected',
          message: `Ignored non-math speech (${parsed.ignoredWords.length} word${parsed.ignoredWords.length === 1 ? '' : 's'} filtered). Only amounts & math terms are accepted.`,
        });
        return;
      }

      let activeMode = s.mode;
      let activeAngle = s.angleMode;
      let modeNotice = '';

      if (parsed.requiresScientific && s.mode === 'normal' && s.autoSwitchScientific) {
        activeMode = 'scientific';
        setMode('scientific');
        modeNotice = ' • Switched to Scientific mode';
      }

      if (parsed.command === 'mode_normal') {
        activeMode = 'normal';
        setMode('normal');
      } else if (parsed.command === 'mode_scientific') {
        activeMode = 'scientific';
        setMode('scientific');
      } else if (parsed.command === 'deg') {
        activeAngle = 'DEG';
        setAngleMode('DEG');
      } else if (parsed.command === 'rad') {
        activeAngle = 'RAD';
        setAngleMode('RAD');
      } else if (parsed.command === 'grad') {
        activeAngle = 'GRAD';
        setAngleMode('GRAD');
      } else if (parsed.command === 'clear') {
        setExpression('');
        setResult('0');
        setError(null);
        setJustEvaluated(false);
        setFilterBanner({ type: 'info', message: 'Cleared calculator via voice' });
        return;
      } else if (parsed.command === 'backspace') {
        setExpression((prev) => prev.slice(0, -1));
        setError(null);
        setJustEvaluated(false);
        setFilterBanner({ type: 'info', message: 'Removed last input via voice' });
        return;
      }

      if (parsed.graphAction) {
        const ga = parsed.graphAction;
        setShowGraph(true);
        if (ga.action === 'clear_graph') {
          setCurves([]);
          setFilterBanner({ type: 'info', message: 'Cleared all curves from graph' });
          return;
        }
        if (ga.action === 'open_graph') {
          setFilterBanner({ type: 'info', message: 'Opened Curves & Graphical Studio' });
          return;
        }
        if (ga.action === 'show_tangent') {
          setShowTangentLine(true);
          const ptEval = ga.point ? evaluateExpression(ga.point, activeAngle) : null;
          if (ptEval && ptEval.ok && !ptEval.symbolic) {
            setTangentX(ptEval.value);
          }
          setFilterBanner({
            type: 'accepted',
            message: `Graphical operation: Tangent line at x₀ = ${ptEval && ptEval.ok ? ptEval.formatted : tangentX}`,
          });
          return;
        }
        if (ga.action === 'shade_integral') {
          setShowShadedIntegral(true);
          if (ga.from && ga.to) {
            const aEv = evaluateExpression(ga.from, activeAngle);
            const bEv = evaluateExpression(ga.to, activeAngle);
            if (aEv.ok && !aEv.symbolic && bEv.ok && !bEv.symbolic) {
              setIntegralA(aEv.value);
              setIntegralB(bEv.value);
            }
          }
          setFilterBanner({ type: 'accepted', message: 'Graphical operation: Shaded definite integral' });
          return;
        }
        if (ga.action === 'plot_cartesian' || ga.action === 'plot_polar') {
          const targetExpr = ga.expression || s.expression;
          if (targetExpr) {
            const palette = ['#4f8cff', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#38bdf8'];
            setCurves((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                kind: ga.action === 'plot_polar' ? 'polar' : 'cartesian',
                expr: targetExpr,
                color: palette[prev.length % palette.length],
                visible: true,
              },
            ]);
            setFilterBanner({
              type: 'accepted',
              message: `Plotted ${ga.action === 'plot_polar' ? 'polar curve r =' : 'curve y ='} ${targetExpr}`,
            });
          } else {
            setFilterBanner({ type: 'info', message: 'Opened Curves & Graphical Studio' });
          }
          return;
        }
      }

      if (!parsed.expression) {
        if (parsed.command === 'equals' && s.expression) {
          evaluateCurrent(s.expression, activeAngle, true);
        } else if (parsed.command) {
          setFilterBanner({
            type: 'info',
            message: `Applied voice command: ${parsed.command.replace('_', ' ')}`,
          });
        }
        return;
      }

      // Build the next expression (chain binary op onto current result or expression)
      let nextExpr = parsed.expression;
      if (parsed.startsWithBinaryOp) {
        const base = s.justEvaluated ? s.result : s.expression || s.result;
        nextExpr = `${base}${parsed.expression}`;
      }

      setExpression(nextExpr);
      setError(null);

      const evalRes = evaluateExpression(nextExpr, activeAngle);
      if (evalRes.ok) {
        setResult(evalRes.formatted);
        setJustEvaluated(true);
        pushHistory(nextExpr, evalRes.formatted, activeMode, true);
        if (s.speakEnabled) {
          speakText(evalRes.formatted);
        }
      } else {
        setJustEvaluated(false);
        // Only show arithmetic/domain errors immediately; let incomplete trailing ops wait for more voice input
        const isIncomplete =
          evalRes.error === 'Unexpected end of expression' ||
          evalRes.error === 'Empty expression';
        if (!isIncomplete || parsed.command === 'equals') {
          setError(evalRes.error);
        }
      }

      const ignoredNote =
        parsed.ignoredWords.length > 0
          ? ` (filtered out ${parsed.ignoredWords.length} non-math word${parsed.ignoredWords.length === 1 ? '' : 's'})`
          : '';
      setFilterBanner({
        type: 'accepted',
        message: `Parsed: ${nextExpr}${ignoredNote}${modeNotice}`,
      });
    },
    [evaluateCurrent, pushHistory]
  );

  const {
    isSupported,
    isListening,
    interimTranscript,
    error: micError,
    toggleListening,
  } = useSpeechRecognition({
    onFinalTranscript: handleVoiceTranscript,
    continuous: true,
  });

  // Live preview of strict filtering while speaking
  const interimPreview = useMemo(() => {
    if (!interimTranscript) return null;
    return parseVoiceInput(interimTranscript, mode);
  }, [interimTranscript, mode]);

  const activePreviewParse = interimPreview ?? lastParse;

  // Live non-destructive preview of current expression
  const livePreview = useMemo(() => {
    if (!expression || justEvaluated) return null;
    const res = evaluateExpression(expression, angleMode);
    return res.ok ? res.formatted : null;
  }, [expression, angleMode, justEvaluated]);

  const appendToken = useCallback((token: string, isOperator = false) => {
    setError(null);
    setExpression((prev) => {
      if (stateRef.current.justEvaluated) {
        setJustEvaluated(false);
        if (isOperator && !/\+ C$/.test(stateRef.current.result)) {
          return `${stateRef.current.result}${token}`;
        }
        return token;
      }
      return `${prev}${token}`;
    });
  }, []);

  const handleClear = useCallback(() => {
    setExpression('');
    setResult('0');
    setError(null);
    setJustEvaluated(false);
  }, []);

  const handleBackspace = useCallback(() => {
    setError(null);
    if (stateRef.current.justEvaluated) {
      setJustEvaluated(false);
    }
    setExpression((prev) => {
      // Remove multi-char function names cleanly
      const funcs = [
        'deg2grad(',
        'grad2deg(',
        'deg2rad(',
        'rad2deg(',
        'nthroot(',
        'atan2(',
        'hypot(',
        'diff(',
        'int(',
        'dms(',
        'deg(',
        '10^(',
        'e^(',
        'exp(',
        'asin(',
        'acos(',
        'atan(',
        'sinh(',
        'cosh(',
        'tanh(',
        'sqrt(',
        'cbrt(',
        'sin(',
        'cos(',
        'tan(',
        'log(',
        'abs(',
        'ln(',
        'mod',
      ];
      for (const fn of funcs) {
        if (prev.endsWith(fn)) {
          return prev.slice(0, -fn.length);
        }
      }
      return prev.slice(0, -1);
    });
  }, []);

  const handleNegate = useCallback(() => {
    setError(null);
    if (stateRef.current.justEvaluated) {
      const val = stateRef.current.result;
      if (val === '0') return;
      const toggled = val.startsWith('-') ? val.slice(1) : `-${val}`;
      setExpression(toggled);
      setResult(toggled);
      return;
    }
    setExpression((prev) => {
      if (!prev) return '-';
      if (prev.startsWith('-')) return prev.slice(1);
      return `-(${prev})`;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        appendToken(e.key);
      } else if (e.key === '.') {
        appendToken('.');
      } else if (e.key === '+') {
        appendToken('+', true);
      } else if (e.key === '-') {
        appendToken('-', true);
      } else if (e.key === '*') {
        appendToken('×', true);
      } else if (e.key === '/') {
        e.preventDefault();
        appendToken('÷', true);
      } else if (e.key === '^') {
        appendToken('^', true);
      } else if (e.key === '%') {
        appendToken('%', true);
      } else if (e.key === '(' || e.key === ')' || e.key === ',') {
        appendToken(e.key);
      } else if (e.key.toLowerCase() === 'x') {
        appendToken('x');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluateCurrent();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        handleClear();
      } else if (e.key.toLowerCase() === 'm') {
        toggleListening();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendToken, evaluateCurrent, handleBackspace, handleClear, toggleListening]);

  const submitManualPhrase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voicePhrase.trim()) return;
    handleVoiceTranscript(voicePhrase);
    setVoicePhrase('');
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <Mic size={18} />
          </div>
          <div>
            <h1>VoxCalc</h1>
            <p className="brand-sub">Strict Voice Normal &amp; Scientific Calculator</p>
          </div>
        </div>

        <div className="header-controls">
          <div className="segmented" role="group" aria-label="Calculator Mode">
            <button
              type="button"
              className={`seg-btn ${mode === 'normal' ? 'active' : ''}`}
              onClick={() => setMode('normal')}
            >
              <Calculator size={15} />
              Normal
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'scientific' ? 'active' : ''}`}
              onClick={() => setMode('scientific')}
            >
              <FlaskConical size={15} />
              Scientific
            </button>
          </div>

          {mode === 'scientific' && (
            <>
              <button
                type="button"
                className="pill-btn mono"
                onClick={() =>
                  setAngleMode((prev) =>
                    prev === 'DEG' ? 'RAD' : prev === 'RAD' ? 'GRAD' : 'DEG'
                  )
                }
                title="Cycle Degrees / Radians / Gradians"
              >
                {angleMode}
              </button>
              <button
                type="button"
                className={`pill-btn ${showAngles ? 'active-pill' : ''}`}
                onClick={() => setShowAngles((prev) => !prev)}
                title="Angle conversions, DMS, and polar angle tools"
              >
                <Compass size={15} />
                <span>Angles</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${showGreek ? 'active-pill' : ''}`}
                onClick={() => setShowGreek((prev) => !prev)}
                title="Show Greek alphabet keypad for algebraic & calculus expressions"
              >
                <span className="mono">αβγ</span>
                <span>Greek</span>
              </button>
            </>
          )}

          <button
            type="button"
            className={`pill-btn ${showGraph ? 'active-pill' : ''}`}
            onClick={() => setShowGraph((prev) => !prev)}
            title="Open Curves & Graphical Operations Studio"
          >
            <LineChart size={15} />
            <span>Curves</span>
          </button>

          <button
            type="button"
            className={`pill-btn ${speakEnabled ? 'active-pill' : ''}`}
            onClick={() => setSpeakEnabled((prev) => !prev)}
            title="Speak evaluated result aloud"
          >
            {speakEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{speakEnabled ? 'Voice Out On' : 'Voice Out Off'}</span>
          </button>

          <button
            type="button"
            className={`pill-btn ${showGuide ? 'active-pill' : ''}`}
            onClick={() => setShowGuide((prev) => !prev)}
          >
            <BookOpen size={15} />
            <span>Voice Words</span>
          </button>
        </div>
      </header>

      {showGuide && (
        <section className="guide-panel" aria-label="Accepted Voice Vocabulary">
          <div className="guide-header">
            <div className="guide-title">
              <Filter size={16} />
              <strong>Strict Voice Input Rules — Amounts &amp; Math Words Only</strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowGuide(false)}
              aria-label="Close voice guide"
            >
              <X size={16} />
            </button>
          </div>
          <p className="guide-desc">
            Every spoken sentence passes through a strict math filter. Filler or unrelated words
            (like &ldquo;please&rdquo;, &ldquo;hello&rdquo;, &ldquo;weather&rdquo;) are automatically
            discarded. Only numeric amounts and recognized math terms enter the calculator.
          </p>
          <div className="guide-grid">
            {VOICE_VOCABULARY.map((section) => (
              <div key={section.group} className="guide-card">
                <h3>{section.group}</h3>
                <p>{section.items}</p>
              </div>
            ))}
          </div>
          <label className="auto-switch-toggle">
            <input
              type="checkbox"
              checked={autoSwitchScientific}
              onChange={(e) => setAutoSwitchScientific(e.target.checked)}
            />
            <span>
              Automatically switch to <strong>Scientific</strong> mode when scientific voice terms
              (e.g., &ldquo;root&rdquo;, &ldquo;sine&rdquo;, &ldquo;log&rdquo;) are spoken
            </span>
          </label>
        </section>
      )}

      <main className="workspace">
        <section className="calculator-card" aria-label="Calculator">
          {/* Voice Control Strip */}
          <div className="voice-panel">
            <div className="voice-row">
              <button
                type="button"
                className={`mic-btn ${isListening ? 'listening' : ''}`}
                onClick={toggleListening}
                aria-pressed={isListening}
                title={isListening ? 'Stop listening (M)' : 'Start voice input (M)'}
              >
                <span className="mic-ring" aria-hidden="true" />
                {isListening ? <Mic size={20} /> : <MicOff size={20} />}
                <span>{isListening ? 'Listening… Tap to Stop' : 'Speak Math'}</span>
              </button>

              <form className="phrase-form" onSubmit={submitManualPhrase}>
                <input
                  ref={phraseInputRef}
                  type="text"
                  value={voicePhrase}
                  onChange={(e) => setVoicePhrase(e.target.value)}
                  placeholder='Test voice phrase e.g. "please divide 144 by 12"'
                  aria-label="Test voice phrase"
                />
                <button type="submit" className="send-btn" title="Run voice filter">
                  <Send size={15} />
                  <span>Filter &amp; Run</span>
                </button>
              </form>
            </div>

            {!isSupported && (
              <div className="voice-warning">
                Live browser microphone recognition isn&apos;t available in this browser context. You
                can still test the strict voice filter using the phrase input or sample chips below.
              </div>
            )}

            {micError && <div className="voice-warning">{micError}</div>}

            {interimTranscript && (
              <div className="interim-line">
                <Sparkles size={13} />
                <span>Hearing: &ldquo;{interimTranscript}&rdquo;</span>
              </div>
            )}

            {activePreviewParse && (
              <div className="filter-inspector" aria-live="polite">
                <div className="filter-meta">
                  <span className="filter-label">
                    <Filter size={12} /> Strict Filter:
                  </span>
                  <span className="badge badge-ok">
                    {activePreviewParse.acceptedTokens.length} math token
                    {activePreviewParse.acceptedTokens.length === 1 ? '' : 's'} accepted
                  </span>
                  <span className="badge badge-skip">
                    {activePreviewParse.ignoredWords.length} irrelevant word
                    {activePreviewParse.ignoredWords.length === 1 ? '' : 's'} ignored
                  </span>
                </div>
                <div className="token-stream">
                  {activePreviewParse.analysis.map((item, index) => (
                    <span
                      key={`${item.raw}-${index}`}
                      className={`token-chip ${item.accepted ? 'accepted' : 'ignored'}`}
                      title={
                        item.accepted
                          ? `Accepted (${item.category} → ${item.mappedTo ?? item.raw})`
                          : 'Ignored (not an amount or math word)'
                      }
                    >
                      {item.raw}
                      {item.accepted && item.mappedTo && item.mappedTo !== item.raw.toLowerCase() && (
                        <small>→{item.mappedTo}</small>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {filterBanner && (
              <div className={`filter-banner ${filterBanner.type}`}>{filterBanner.message}</div>
            )}

            <div className="sample-strip" aria-label="Sample voice phrases">
              <span className="sample-label">Try voice:</span>
              {SAMPLE_VOICE_PHRASES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  className="sample-chip"
                  onClick={() => handleVoiceTranscript(sample.phrase)}
                  title={`"${sample.phrase}" — ${sample.note}`}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display */}
          <div className="display-panel">
            <div className="display-badges">
              <span className="mode-badge">{mode === 'scientific' ? 'SCIENTIFIC' : 'NORMAL'}</span>
              {mode === 'scientific' && <span className="mode-badge">{angleMode}</span>}
              {justEvaluated && <span className="mode-badge eval-badge">RESULT</span>}
              {/[xα-ωΑ-Ω]/.test(justEvaluated ? result : livePreview ?? '') && (
                <span className="mode-badge sym-badge">ALGEBRAIC</span>
              )}
            </div>
            <div className="expression-line" title={expression || '0'}>
              {expression || '0'}
            </div>
            <div className={`result-line ${error ? 'has-error' : ''}`}>
              {error ? error : justEvaluated ? result : livePreview ?? result}
            </div>
          </div>

          {/* Keypad */}
          <div className={`keypad-wrapper ${mode}`}>
            {mode === 'scientific' && (
              <div className="sci-pad" aria-label="Scientific functions">
                <button type="button" className="key key-sci" onClick={() => appendToken('sin(')}>
                  sin
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('cos(')}>
                  cos
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('tan(')}>
                  tan
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('log(')}>
                  log
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('ln(')}>
                  ln
                </button>

                <button type="button" className="key key-sci" onClick={() => appendToken('asin(')}>
                  sin⁻¹
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('acos(')}>
                  cos⁻¹
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('atan(')}>
                  tan⁻¹
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('√(')}>
                  √x
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('∛(')}>
                  ∛x
                </button>

                <button type="button" className="key key-sci" onClick={() => appendToken('²', true)}>
                  x²
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('³', true)}>
                  x³
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('^', true)}>
                  xʸ
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('e^(')}>
                  eˣ
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('10^(')}>
                  10ˣ
                </button>

                <button
                  type="button"
                  className="key key-sci key-calc"
                  onClick={() => appendToken('diff(')}
                  title="Differentiate: diff(expr) or diff(expr, x0)"
                >
                  d/dx
                </button>
                <button
                  type="button"
                  className="key key-sci key-calc"
                  onClick={() => appendToken('int(')}
                  title="Integrate: int(expr) or int(expr, a, b)"
                >
                  ∫dx
                </button>
                <button
                  type="button"
                  className="key key-sci key-calc"
                  onClick={() => appendToken('x')}
                  title="Variable x"
                >
                  x
                </button>
                <button
                  type="button"
                  className="key key-sci"
                  onClick={() => appendToken(', ')}
                  title="Argument separator for bounds/point"
                >
                  ,
                </button>
                <button
                  type="button"
                  className="key key-sci"
                  onClick={() => appendToken('nthroot(')}
                  title="nth root: nthroot(n, x)"
                >
                  ⁿ√x
                </button>

                <button type="button" className="key key-sci" onClick={() => appendToken('(')}>
                  (
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken(')')}>
                  )
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('!', true)}>
                  n!
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('π')}>
                  π
                </button>
                <button type="button" className="key key-sci" onClick={() => appendToken('e')}>
                  e
                </button>
              </div>
            )}

            <div className="std-pad" aria-label="Standard keypad">
              <button type="button" className="key key-util" onClick={handleClear}>
                AC
              </button>
              <button
                type="button"
                className="key key-util"
                onClick={handleBackspace}
                aria-label="Backspace"
              >
                <Delete size={18} />
              </button>
              <button type="button" className="key key-util" onClick={() => appendToken('%', true)}>
                %
              </button>
              <button type="button" className="key key-op" onClick={() => appendToken('÷', true)}>
                ÷
              </button>

              <button type="button" className="key" onClick={() => appendToken('7')}>
                7
              </button>
              <button type="button" className="key" onClick={() => appendToken('8')}>
                8
              </button>
              <button type="button" className="key" onClick={() => appendToken('9')}>
                9
              </button>
              <button type="button" className="key key-op" onClick={() => appendToken('×', true)}>
                ×
              </button>

              <button type="button" className="key" onClick={() => appendToken('4')}>
                4
              </button>
              <button type="button" className="key" onClick={() => appendToken('5')}>
                5
              </button>
              <button type="button" className="key" onClick={() => appendToken('6')}>
                6
              </button>
              <button type="button" className="key key-op" onClick={() => appendToken('-', true)}>
                −
              </button>

              <button type="button" className="key" onClick={() => appendToken('1')}>
                1
              </button>
              <button type="button" className="key" onClick={() => appendToken('2')}>
                2
              </button>
              <button type="button" className="key" onClick={() => appendToken('3')}>
                3
              </button>
              <button type="button" className="key key-op" onClick={() => appendToken('+', true)}>
                +
              </button>

              <button type="button" className="key" onClick={handleNegate}>
                +/−
              </button>
              <button type="button" className="key" onClick={() => appendToken('0')}>
                0
              </button>
              <button type="button" className="key" onClick={() => appendToken('.')}>
                .
              </button>
              <button
                type="button"
                className="key key-eq"
                onClick={() => evaluateCurrent()}
              >
                =
              </button>
            </div>
          </div>

          {mode === 'scientific' && showAngles && (
            <div className="angles-panel" aria-label="Angle Tools and Conversions">
              <div className="greek-header">
                <span>Angles &amp; Coordinate Conversions ({angleMode})</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowAngles(false)}
                  aria-label="Close Angles panel"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="angles-grid">
                <button type="button" className="key key-angle" onClick={() => appendToken('°', true)} title="Degree suffix (works in any angle mode)">
                  °
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('deg2rad(')} title="Degrees to Radians">
                  deg→rad
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('rad2deg(')} title="Radians to Degrees">
                  rad→deg
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('deg2grad(')} title="Degrees to Gradians">
                  deg→grad
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('grad2deg(')} title="Gradians to Degrees">
                  grad→deg
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('dms(')} title="Decimal degrees to DD° MM' SS&quot;">
                  →DMS
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('deg(')} title="DMS to decimal degrees: deg(d, m, s)">
                  DMS→°
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('atan2(')} title="Polar angle atan2(y, x)">
                  ∠atan2
                </button>
                <button type="button" className="key key-angle" onClick={() => appendToken('hypot(')} title="Vector radius hypot(x, y)">
                  r=hypot
                </button>
              </div>
            </div>
          )}

          {mode === 'scientific' && showGreek && (
            <div className="greek-panel" aria-label="Greek Alphabet Symbols">
              <div className="greek-header">
                <span>Greek Alphabet (Algebra &amp; Calculus Symbols)</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowGreek(false)}
                  aria-label="Close Greek panel"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="greek-grid">
                {GREEK_ALPHABET.map((g) => (
                  <button
                    key={g.symbol}
                    type="button"
                    className="key key-greek"
                    onClick={() => appendToken(g.symbol)}
                    title={`${g.name} (${g.symbol}) — say "${g.name}"`}
                  >
                    <span>{g.symbol}</span>
                    <small>{g.name}</small>
                  </button>
                ))}
                {MATH_UPPERCASE_GREEK.map((g) => (
                  <button
                    key={g.symbol}
                    type="button"
                    className="key key-greek key-greek-upper"
                    onClick={() => appendToken(g.symbol)}
                    title={`${g.name} (${g.symbol}) — say "${g.name}"`}
                  >
                    <span>{g.symbol}</span>
                    <small>{g.name.replace('capital ', '')}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <aside className="history-card" aria-label="Calculation History">
          <div className="history-header">
            <div className="history-title">
              <History size={16} />
              <h2>History</h2>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                className="clear-history-btn"
                onClick={() => setHistory([])}
                title="Clear history"
              >
                <Trash2 size={14} />
                Clear
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="history-empty">
              <p>No calculations yet.</p>
              <span>
                Click <strong>Speak Math</strong> or try a sample voice phrase like{' '}
                <em>&ldquo;twenty five times four&rdquo;</em>.
              </span>
            </div>
          ) : (
            <ul className="history-list">
              {history.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="history-item"
                    onClick={() => {
                      setMode(item.mode);
                      setExpression(item.expression);
                      setResult(item.result);
                      setError(null);
                      setJustEvaluated(true);
                    }}
                  >
                    <div className="history-item-top">
                      <span className="history-expr">{item.expression}</span>
                      <span className="history-tags">
                        {item.viaVoice && (
                          <span className="voice-tag" title="Entered via voice">
                            <Mic size={11} />
                          </span>
                        )}
                        <span className="hist-mode-tag">{item.mode === 'scientific' ? 'SCI' : 'STD'}</span>
                      </span>
                    </div>
                    <div className="history-res">= {item.result}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </main>

      {showGraph && (
        <GraphPanel
          angleMode={angleMode}
          curves={curves}
          onCurvesChange={setCurves}
          showDerivative={showDerivativeCurve}
          onToggleDerivative={setShowDerivativeCurve}
          showTangent={showTangentLine}
          onToggleTangent={setShowTangentLine}
          tangentX={tangentX}
          onTangentXChange={setTangentX}
          showIntegral={showShadedIntegral}
          onToggleIntegral={setShowShadedIntegral}
          integralA={integralA}
          integralB={integralB}
          onIntegralBoundsChange={(a, b) => {
            setIntegralA(a);
            setIntegralB(b);
          }}
          showFeatures={showGraphFeatures}
          onToggleFeatures={setShowGraphFeatures}
          activeCalcExpression={expression}
        />
      )}
    </div>
  );
}
