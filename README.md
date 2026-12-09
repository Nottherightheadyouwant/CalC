# VoxCalc — Strict Voice Normal & Scientific Calculator

VoxCalc is a Normal & Scientific voice calculator built with React, TypeScript, and Vite. Spoken input passes through a strict math domain filter that extracts only numeric amounts, Greek symbols, mathematical operators, calculus expressions, and calculator commands while ignoring filler or unrelated words.

## Features

- **Normal & Scientific Modes**: Standard arithmetic keypad plus a 5×5 Scientific keypad (`sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `log`, `ln`, `√`, `∛`, `ⁿ√x`, `x²`, `x³`, `xʸ`, `eˣ`, `10ˣ`, `n!`, `π`, `e`).
- **Strict Voice Filter**: Uses the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and a manual voice phrase tester, displaying accepted math tokens and filtered-out irrelevant words in real time.
- **Calculus & Exponents**: Symbolic and numerical differentiation (`diff(expr)`, `diff(expr, x0)`), indefinite and definite integration (`int(expr)`, `int(expr, a, b)`), and `n`-th roots / exponents.
- **Greek Alphabet & Algebra**: Full Greek symbol keypad (`α`–`ω` and math uppercase symbols) with algebraic simplification (`2α + 3α → 5α`) and Greek calculus variables (`diff(sin(θ)) → cos(θ)`).
- **Angles & Coordinate Conversions**: `DEG`, `RAD`, and `GRAD` modes, explicit `°` suffix, `deg2rad`, `rad2deg`, `deg2grad`, `grad2deg`, `dms`, `deg`, `atan2`, and `hypot`.
- **Curves & Graphical Operations**: Interactive pan/zoom canvas supporting Cartesian (`y = f(x)`), Polar (`r = f(θ)`), and Parametric (`x(t), y(t)`) curves, derivative curve overlays, live tangent lines, shaded definite integrals, and root/intersection detection.

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Type-check with `tsc -b` and build production assets with Vite
- `npm test` — Run the Vitest unit test suite (`src/engine/__tests__/calculator.test.ts`)
