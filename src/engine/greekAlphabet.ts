export interface GreekLetterInfo {
  symbol: string;
  name: string;
  voiceAliases: string[];
  uppercase?: string;
}

export const GREEK_ALPHABET: GreekLetterInfo[] = [
  { symbol: 'α', name: 'alpha', voiceAliases: ['alpha'], uppercase: 'Α' },
  { symbol: 'β', name: 'beta', voiceAliases: ['beta'], uppercase: 'Β' },
  { symbol: 'γ', name: 'gamma', voiceAliases: ['gamma'], uppercase: 'Γ' },
  { symbol: 'δ', name: 'delta', voiceAliases: ['delta'], uppercase: 'Δ' },
  { symbol: 'ε', name: 'epsilon', voiceAliases: ['epsilon'], uppercase: 'Ε' },
  { symbol: 'ζ', name: 'zeta', voiceAliases: ['zeta'], uppercase: 'Ζ' },
  { symbol: 'η', name: 'eta', voiceAliases: ['eta'], uppercase: 'Η' },
  { symbol: 'θ', name: 'theta', voiceAliases: ['theta'], uppercase: 'Θ' },
  { symbol: 'ι', name: 'iota', voiceAliases: ['iota'], uppercase: 'Ι' },
  { symbol: 'κ', name: 'kappa', voiceAliases: ['kappa'], uppercase: 'Κ' },
  { symbol: 'λ', name: 'lambda', voiceAliases: ['lambda'], uppercase: 'Λ' },
  { symbol: 'μ', name: 'mu', voiceAliases: ['mu'], uppercase: 'Μ' },
  { symbol: 'ν', name: 'nu', voiceAliases: ['nu'], uppercase: 'Ν' },
  { symbol: 'ξ', name: 'xi', voiceAliases: ['xi'], uppercase: 'Ξ' },
  { symbol: 'ο', name: 'omicron', voiceAliases: ['omicron'], uppercase: 'Ο' },
  { symbol: 'π', name: 'pi', voiceAliases: ['pi', 'pie'], uppercase: 'Π' },
  { symbol: 'ρ', name: 'rho', voiceAliases: ['rho'], uppercase: 'Ρ' },
  { symbol: 'σ', name: 'sigma', voiceAliases: ['sigma'], uppercase: 'Σ' },
  { symbol: 'τ', name: 'tau', voiceAliases: ['tau'], uppercase: 'Τ' },
  { symbol: 'υ', name: 'upsilon', voiceAliases: ['upsilon'], uppercase: 'Υ' },
  { symbol: 'φ', name: 'phi', voiceAliases: ['phi'], uppercase: 'Φ' },
  { symbol: 'χ', name: 'chi', voiceAliases: ['chi'], uppercase: 'Χ' },
  { symbol: 'ψ', name: 'psi', voiceAliases: ['psi'], uppercase: 'Ψ' },
  { symbol: 'ω', name: 'omega', voiceAliases: ['omega'], uppercase: 'Ω' },
];

// Uppercase Greek letters commonly used as distinct math/physics symbols (Δ, Σ, Π, Ω, Θ, Φ, Λ, Γ, Ψ, Ξ)
export const MATH_UPPERCASE_GREEK: Array<{ symbol: string; name: string }> = [
  { symbol: 'Γ', name: 'capital gamma' },
  { symbol: 'Δ', name: 'capital delta' },
  { symbol: 'Θ', name: 'capital theta' },
  { symbol: 'Λ', name: 'capital lambda' },
  { symbol: 'Ξ', name: 'capital xi' },
  { symbol: 'Π', name: 'capital pi' },
  { symbol: 'Σ', name: 'capital sigma' },
  { symbol: 'Φ', name: 'capital phi' },
  { symbol: 'Ψ', name: 'capital psi' },
  { symbol: 'Ω', name: 'capital omega' },
];

// Set of Greek symbols treated as algebraic variables (excludes lowercase 'π' which is the constant Math.PI)
export const GREEK_VARIABLE_SYMBOLS = new Set<string>([
  ...GREEK_ALPHABET.filter((g) => g.symbol !== 'π').map((g) => g.symbol),
  ...MATH_UPPERCASE_GREEK.map((g) => g.symbol),
]);

export const GREEK_VOICE_MAP: Record<string, string> = Object.fromEntries(
  GREEK_ALPHABET.flatMap((g) => g.voiceAliases.map((alias) => [alias, g.symbol]))
);

export const ALL_GREEK_CHAR_REGEX = /[α-ωΑ-Ω]/;
