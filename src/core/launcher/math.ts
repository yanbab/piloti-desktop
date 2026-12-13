import { dateLocale } from "@/core/system/date-locale";

/** `3,5` and `1 234` as the language writes them, to what the tokens read. */
function plainNumbers(expr: string, locale: string): string {
  const decimal = new Intl.NumberFormat(locale).formatToParts(0.5).find((p) => p.type === "decimal")?.value;
  // The narrow spaces a copied number holds.
  const joined = expr.replace(/(\d)[\u00a0\u202f](?=\d{3})/g, "$1");
  return decimal === ","
    ? joined.replace(/(\d),(?=\d)/g, "$1.")
    : joined.replace(/\b\d{1,3}(?:,\d{3})+\b/g, (number) => number.replace(/,/g, ""));
}

export interface LauncherMathResult {
  expression: string;
  result: string;
  rawValue: number;
}

type Token =
  | { kind: "num"; value: number }
  | { kind: "id"; value: string }
  | { kind: "op"; value: "+" | "-" | "*" | "/" | "%" | "^" }
  | { kind: "paren"; value: "(" | ")" };

function tokenizeMath(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ kind: "paren", value: ch });
      i += 1;
      continue;
    }
    if (ch === "*" && input[i + 1] === "*") {
      tokens.push({ kind: "op", value: "^" });
      i += 2;
      continue;
    }
    if (
      ch === "+" ||
      ch === "-" ||
      ch === "*" ||
      ch === "/" ||
      ch === "%" ||
      ch === "^"
    ) {
      tokens.push({ kind: "op", value: ch });
      i += 1;
      continue;
    }
    if (ch === "×") {
      tokens.push({ kind: "op", value: "*" });
      i += 1;
      continue;
    }
    if (ch === "÷") {
      tokens.push({ kind: "op", value: "/" });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const rest = input.slice(i);
      const match =
        /^(?:0x[0-9a-fA-F]+|0b[01]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i.exec(
          rest,
        );
      if (!match) return null;
      const raw = match[0];
      const num = raw.toLowerCase().startsWith("0x")
        ? Number.parseInt(raw.slice(2), 16)
        : raw.toLowerCase().startsWith("0b")
          ? Number.parseInt(raw.slice(2), 2)
          : Number.parseFloat(raw);
      if (!Number.isFinite(num)) return null;
      tokens.push({ kind: "num", value: num });
      i += raw.length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const rest = input.slice(i);
      const match = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(rest);
      if (!match) return null;
      tokens.push({ kind: "id", value: match[0].toLowerCase() });
      i += match[0].length;
      continue;
    }
    return null;
  }
  return tokens;
}

const FUNCTIONS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  ln: Math.log,
  log: Math.log10,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

interface UnitDef {
  category: string;
  factor: number;
  label: string;
}

const LINEAR_UNITS: Record<string, UnitDef> = {
  // Length (base: m)
  mm: { category: "length", factor: 0.001, label: "mm" },
  cm: { category: "length", factor: 0.01, label: "cm" },
  m: { category: "length", factor: 1, label: "m" },
  meter: { category: "length", factor: 1, label: "m" },
  meters: { category: "length", factor: 1, label: "m" },
  metre: { category: "length", factor: 1, label: "m" },
  metres: { category: "length", factor: 1, label: "m" },
  km: { category: "length", factor: 1000, label: "km" },
  in: { category: "length", factor: 0.0254, label: "in" },
  inch: { category: "length", factor: 0.0254, label: "in" },
  inches: { category: "length", factor: 0.0254, label: "in" },
  ft: { category: "length", factor: 0.3048, label: "ft" },
  foot: { category: "length", factor: 0.3048, label: "ft" },
  feet: { category: "length", factor: 0.3048, label: "ft" },
  yd: { category: "length", factor: 0.9144, label: "yd" },
  yard: { category: "length", factor: 0.9144, label: "yd" },
  yards: { category: "length", factor: 0.9144, label: "yd" },
  mi: { category: "length", factor: 1609.344, label: "mi" },
  mile: { category: "length", factor: 1609.344, label: "mi" },
  miles: { category: "length", factor: 1609.344, label: "mi" },
  // Mass (base: g)
  mg: { category: "mass", factor: 0.001, label: "mg" },
  g: { category: "mass", factor: 1, label: "g" },
  kg: { category: "mass", factor: 1000, label: "kg" },
  t: { category: "mass", factor: 1_000_000, label: "t" },
  tonne: { category: "mass", factor: 1_000_000, label: "t" },
  tonnes: { category: "mass", factor: 1_000_000, label: "t" },
  oz: { category: "mass", factor: 28.349523125, label: "oz" },
  ounce: { category: "mass", factor: 28.349523125, label: "oz" },
  ounces: { category: "mass", factor: 28.349523125, label: "oz" },
  lb: { category: "mass", factor: 453.59237, label: "lb" },
  lbs: { category: "mass", factor: 453.59237, label: "lb" },
  pound: { category: "mass", factor: 453.59237, label: "lb" },
  pounds: { category: "mass", factor: 453.59237, label: "lb" },
  // Data (base: byte)
  b: { category: "data", factor: 1, label: "B" },
  byte: { category: "data", factor: 1, label: "B" },
  bytes: { category: "data", factor: 1, label: "B" },
  kb: { category: "data", factor: 1000, label: "KB" },
  mb: { category: "data", factor: 1e6, label: "MB" },
  gb: { category: "data", factor: 1e9, label: "GB" },
  tb: { category: "data", factor: 1e12, label: "TB" },
  kib: { category: "data", factor: 1024, label: "KiB" },
  mib: { category: "data", factor: 1024 ** 2, label: "MiB" },
  gib: { category: "data", factor: 1024 ** 3, label: "GiB" },
  tib: { category: "data", factor: 1024 ** 4, label: "TiB" },
  // Time (base: s)
  ms: { category: "time", factor: 0.001, label: "ms" },
  s: { category: "time", factor: 1, label: "s" },
  sec: { category: "time", factor: 1, label: "s" },
  secs: { category: "time", factor: 1, label: "s" },
  second: { category: "time", factor: 1, label: "s" },
  seconds: { category: "time", factor: 1, label: "s" },
  min: { category: "time", factor: 60, label: "min" },
  mins: { category: "time", factor: 60, label: "min" },
  minute: { category: "time", factor: 60, label: "min" },
  minutes: { category: "time", factor: 60, label: "min" },
  h: { category: "time", factor: 3600, label: "h" },
  hr: { category: "time", factor: 3600, label: "h" },
  hrs: { category: "time", factor: 3600, label: "h" },
  hour: { category: "time", factor: 3600, label: "h" },
  hours: { category: "time", factor: 3600, label: "h" },
  d: { category: "time", factor: 86400, label: "d" },
  day: { category: "time", factor: 86400, label: "d" },
  days: { category: "time", factor: 86400, label: "d" },
  wk: { category: "time", factor: 604800, label: "wk" },
  week: { category: "time", factor: 604800, label: "wk" },
  weeks: { category: "time", factor: 604800, label: "wk" },
  // Speed (base: m/s)
  "m/s": { category: "speed", factor: 1, label: "m/s" },
  "km/h": { category: "speed", factor: 1 / 3.6, label: "km/h" },
  kmh: { category: "speed", factor: 1 / 3.6, label: "km/h" },
  kph: { category: "speed", factor: 1 / 3.6, label: "km/h" },
  mph: { category: "speed", factor: 0.44704, label: "mph" },
  kn: { category: "speed", factor: 1852 / 3600, label: "kn" },
  knot: { category: "speed", factor: 1852 / 3600, label: "kn" },
  knots: { category: "speed", factor: 1852 / 3600, label: "kn" },
  // Volume (base: ml)
  ml: { category: "volume", factor: 1, label: "ml" },
  l: { category: "volume", factor: 1000, label: "L" },
  liter: { category: "volume", factor: 1000, label: "L" },
  liters: { category: "volume", factor: 1000, label: "L" },
  litre: { category: "volume", factor: 1000, label: "L" },
  litres: { category: "volume", factor: 1000, label: "L" },
  gal: { category: "volume", factor: 3785.411784, label: "gal" },
  gallon: { category: "volume", factor: 3785.411784, label: "gal" },
  gallons: { category: "volume", factor: 3785.411784, label: "gal" },
};

const TEMP_UNITS: Record<string, { toC: (v: number) => number; fromC: (c: number) => number; label: string }> = {
  c: { toC: (v) => v, fromC: (c) => c, label: "°C" },
  "°c": { toC: (v) => v, fromC: (c) => c, label: "°C" },
  celsius: { toC: (v) => v, fromC: (c) => c, label: "°C" },
  f: { toC: (v) => ((v - 32) * 5) / 9, fromC: (c) => (c * 9) / 5 + 32, label: "°F" },
  "°f": { toC: (v) => ((v - 32) * 5) / 9, fromC: (c) => (c * 9) / 5 + 32, label: "°F" },
  fahrenheit: { toC: (v) => ((v - 32) * 5) / 9, fromC: (c) => (c * 9) / 5 + 32, label: "°F" },
  k: { toC: (v) => v - 273.15, fromC: (c) => c + 273.15, label: "K" },
  kelvin: { toC: (v) => v - 273.15, fromC: (c) => c + 273.15, label: "K" },
};

const UNIT_CONVERSION_RE = /^(-?\d+(?:\.\d+)?)\s*([a-zA-Z°/]+)\s+(?:to|in|en|->|=)\s+([a-zA-Z°/]+)$/;

function evaluateUnitConversion(expr: string, locale: string): LauncherMathResult | null {
  const match = UNIT_CONVERSION_RE.exec(plainNumbers(expr, locale));
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const fromKey = match[2]!.toLowerCase();
  const toKey = match[3]!.toLowerCase();

  let converted: number | null = null;
  let targetLabel = "";

  const fromTemp = TEMP_UNITS[fromKey];
  const toTemp = TEMP_UNITS[toKey];
  if (fromTemp && toTemp) {
    converted = toTemp.fromC(fromTemp.toC(amount));
    targetLabel = toTemp.label;
  } else {
    const fromLin = LINEAR_UNITS[fromKey];
    const toLin = LINEAR_UNITS[toKey];
    if (fromLin && toLin && fromLin.category === toLin.category) {
      converted = (amount * fromLin.factor) / toLin.factor;
      targetLabel = toLin.label;
    }
  }

  if (converted === null || !Number.isFinite(converted)) return null;
  const rounded = Number(converted.toPrecision(12));
  const formatted = rounded.toLocaleString(locale, { maximumFractionDigits: 6 });
  return {
    expression: expr,
    result: `${formatted} ${targetLabel}`,
    rawValue: rounded,
  };
}

export function evaluateLauncherMath(
  rawQuery: string,
  /** The numbers are read and written as this language does. */
  locale: string = dateLocale(),
): LauncherMathResult | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;
  const hasLeadingEq = trimmed.startsWith("=");
  const expr = (hasLeadingEq ? trimmed.slice(1) : trimmed).trim();
  if (!expr) return null;

  const converted = evaluateUnitConversion(expr, locale);
  if (converted) return converted;

  const tokens = tokenizeMath(plainNumbers(expr, locale));
  if (!tokens || tokens.length === 0) return null;

  // Require at least one operator, function call, hex/binary literal, or leading '='
  const hasOperatorOrFn =
    hasLeadingEq ||
    /^0[xb]/i.test(expr) ||
    tokens.some(
      (t) =>
        t.kind === "op" ||
        (t.kind === "id" && (Object.hasOwn(FUNCTIONS, t.value) || Object.hasOwn(CONSTANTS, t.value))),
    );
  if (!hasOperatorOrFn || (tokens.length === 1 && tokens[0]?.kind === "num" && !hasLeadingEq && !/^0[xb]/i.test(expr))) {
    return null;
  }

  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens!.length) {
      const t = tokens![pos]!;
      if (t.kind === "op" && (t.value === "+" || t.value === "-")) {
        pos += 1;
        const right = parseTerm();
        left = t.value === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (pos < tokens!.length) {
      const t = tokens![pos]!;
      if (
        t.kind === "op" &&
        (t.value === "*" || t.value === "/" || t.value === "%")
      ) {
        pos += 1;
        const right = parsePower();
        if ((t.value === "/" || t.value === "%") && right === 0) {
          return Number.NaN;
        }
        left =
          t.value === "*"
            ? left * right
            : t.value === "/"
              ? left / right
              : left % right;
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    const t = tokens![pos];
    if (t && t.kind === "op" && t.value === "^") {
      pos += 1;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    const t = tokens![pos];
    if (t && t.kind === "op" && (t.value === "+" || t.value === "-")) {
      pos += 1;
      const val = parseUnary();
      return t.value === "-" ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = tokens![pos];
    if (!t) return Number.NaN;
    if (t.kind === "num") {
      pos += 1;
      return t.value;
    }
    if (t.kind === "id") {
      pos += 1;
      if (Object.hasOwn(CONSTANTS, t.value)) {
        return CONSTANTS[t.value]!;
      }
      const fn = FUNCTIONS[t.value];
      const open = tokens![pos];
      if (!fn || !open || open.kind !== "paren" || open.value !== "(") {
        return Number.NaN;
      }
      pos += 1;
      const arg = parseExpression();
      const close = tokens![pos];
      if (!close || close.kind !== "paren" || close.value !== ")") {
        return Number.NaN;
      }
      pos += 1;
      return fn(arg);
    }
    if (t.kind === "paren" && t.value === "(") {
      pos += 1;
      const val = parseExpression();
      const close = tokens![pos];
      if (!close || close.kind !== "paren" || close.value !== ")") {
        return Number.NaN;
      }
      pos += 1;
      return val;
    }
    return Number.NaN;
  }

  const value = parseExpression();
  if (pos !== tokens.length || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Number(value.toPrecision(12));
  const formatted = rounded.toLocaleString(locale, {
    maximumFractionDigits: 10,
  });

  return {
    expression: expr,
    result: formatted,
    rawValue: rounded,
  };
}

