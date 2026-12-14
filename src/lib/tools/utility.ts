import os from "node:os";

/* Utility tools: a safe calculator (recursive-descent parser — never eval),
 * current date/time, and non-secret device info. */

const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  log: Math.log10,
  ln: Math.log,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      if (src[j] === "e" || src[j] === "E") {
        // scientific notation: 1e3, 2.5E-4
        let k = j + 1;
        if (src[k] === "+" || src[k] === "-") k++;
        if (/[0-9]/.test(src[k] ?? "")) {
          while (k < src.length && /[0-9]/.test(src[k])) k++;
          j = k;
        }
      }
      const v = Number(src.slice(i, j));
      if (!Number.isFinite(v)) throw new Error(`Unexpected token "${src.slice(i, j)}"`);
      out.push({ t: "num", v });
      i = j;
    } else if (/[a-zA-Z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[a-zA-Z_0-9]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j).toLowerCase() });
      i = j;
    } else if ("+-*/%^(),".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else {
      throw new Error(`Unexpected token "${c}"`);
    }
  }
  return out;
}

export function calculate(expr: string): number {
  if (expr.length > 500) throw new Error("Expression too long");
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new Error(`Unexpected token "${peek()?.v ?? "end"}"`);
    p++;
  };

  // expr := term (('+'|'-') term)*
  function parseExpr(): number {
    let v = parseTerm();
    while (isOp("+") || isOp("-")) {
      const op = toks[p++].v;
      const r = parseTerm();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  // term := unary (('*'|'/'|'%') unary)*
  function parseTerm(): number {
    let v = parseUnary();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = toks[p++].v;
      const r = parseUnary();
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  }
  // unary := '-' unary | '+' unary | power   (so -3^2 = -(3^2))
  function parseUnary(): number {
    if (isOp("-")) {
      p++;
      return -parseUnary();
    }
    if (isOp("+")) {
      p++;
      return parseUnary();
    }
    return parsePower();
  }
  // power := primary ('^' unary)?   (right-assoc)
  function parsePower(): number {
    const base = parsePrimary();
    if (isOp("^")) {
      p++;
      return Math.pow(base, parseUnary());
    }
    return base;
  }
  function parsePrimary(): number {
    const tk = peek();
    if (!tk) throw new Error('Unexpected token "end"');
    if (tk.t === "num") {
      p++;
      return tk.v;
    }
    if (tk.t === "op" && tk.v === "(") {
      p++;
      const v = parseExpr();
      expectOp(")");
      return v;
    }
    if (tk.t === "id") {
      p++;
      if (tk.v in CONSTS) return CONSTS[tk.v];
      const fn = FUNCS[tk.v];
      if (fn) {
        expectOp("(");
        const v = parseExpr();
        expectOp(")");
        return fn(v);
      }
      throw new Error(`Unexpected token "${tk.v}"`);
    }
    throw new Error(`Unexpected token "${tk.v}"`);
  }

  const result = parseExpr();
  if (p < toks.length) throw new Error(`Unexpected token "${toks[p].v}"`);
  return result;
}

export function currentDateTime(timezone?: string) {
  const now = new Date();
  let tz = timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return { iso: now.toISOString(), local: fmt.format(now), timezone: tz };
}

export type ClientDeviceInfo = {
  userAgent?: string;
  screen?: string;
  language?: string;
  battery?: number;
  online?: boolean;
};

export function deviceInfo(provider: { name: string; model: string }, client?: ClientDeviceInfo) {
  return {
    server: {
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpus: os.cpus().length,
      totalMemoryGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
      freeMemoryGB: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
      node: process.version,
    },
    client: client ?? null,
    provider: { name: provider.name, model: provider.model },
  };
}
