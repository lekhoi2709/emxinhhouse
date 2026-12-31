/**
 * Safe, zero-eval recursive-descent math expression evaluator for user-defined formulas.
 * Supports:
 * - Operators: +, -, *, /, ^, comparisons (>, <, >=, <=, ==)
 * - Parentheses: (...)
 * - Variables: alphanumeric + underscore (e.g. unit_cost, margin_pct, weight_kg)
 * - Functions: round(x), ceil(x), floor(x), abs(x), min(a, b, ...), max(a, b, ...), if(cond, a, b)
 */

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

const BUILTIN_FUNCTIONS = new Set([
  "round",
  "ceil",
  "floor",
  "abs",
  "min",
  "max",
  "if",
]);

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dots = 0;
      while (i < expr.length && /[0-9._]/.test(expr[i])) {
        if (expr[i] === ".") dots++;
        i++;
      }
      if (dots > 1) {
        throw new Error(`Số không hợp lệ tại vị trí ${start + 1}`);
      }
      const num = Number.parseFloat(expr.slice(start, i).replace(/_/g, ""));
      if (Number.isNaN(num)) {
        throw new Error(`Số không hợp lệ tại vị trí ${start + 1}`);
      }
      tokens.push({ type: "num", value: num });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        i++;
      }
      tokens.push({ type: "id", value: expr.slice(start, i) });
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }

    const two = expr.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "==" || two === "!=") {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }

    if ("+-*/^><".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }

    throw new Error(`Ký tự không hỗ trợ: '${ch}'`);
  }

  return tokens;
}

/** Extracts ordered unique variable names referenced in an expression (excluding function names). */
export function extractVariables(expression: string): string[] {
  try {
    const tokens = tokenize(expression);
    const seen = new Set<string>();
    const vars: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === "id") {
        const nextIsParen = tokens[i + 1]?.type === "lparen";
        if (!nextIsParen && !BUILTIN_FUNCTIONS.has(tok.value.toLowerCase()) && !seen.has(tok.value)) {
          seen.add(tok.value);
          vars.push(tok.value);
        }
      }
    }
    return vars;
  } catch {
    return [];
  }
}

export interface EvalResult {
  ok: true;
  value: number;
}

export interface EvalError {
  ok: false;
  error: string;
}

export function evaluateFormula(
  expression: string,
  variables: Record<string, number>
): EvalResult | EvalError {
  if (!expression.trim()) {
    return { ok: false, error: "Công thức đang trống" };
  }

  try {
    const tokens = tokenize(expression);
    let pos = 0;

    function peek(): Token | undefined {
      return tokens[pos];
    }

    function consume(): Token {
      return tokens[pos++];
    }

    function parseComparison(): number {
      let left = parseAdditive();
      while (true) {
        const tok = peek();
        if (
          tok?.type === "op" &&
          (tok.value === ">" ||
            tok.value === "<" ||
            tok.value === ">=" ||
            tok.value === "<=" ||
            tok.value === "==" ||
            tok.value === "!=")
        ) {
          consume();
          const right = parseAdditive();
          switch (tok.value) {
            case ">":
              left = left > right ? 1 : 0;
              break;
            case "<":
              left = left < right ? 1 : 0;
              break;
            case ">=":
              left = left >= right ? 1 : 0;
              break;
            case "<=":
              left = left <= right ? 1 : 0;
              break;
            case "==":
              left = Math.abs(left - right) < 1e-9 ? 1 : 0;
              break;
            case "!=":
              left = Math.abs(left - right) >= 1e-9 ? 1 : 0;
              break;
          }
        } else {
          break;
        }
      }
      return left;
    }

    function parseAdditive(): number {
      let left = parseMultiplicative();
      while (true) {
        const tok = peek();
        if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
          consume();
          const right = parseMultiplicative();
          left = tok.value === "+" ? left + right : left - right;
        } else {
          break;
        }
      }
      return left;
    }

    function parseMultiplicative(): number {
      let left = parsePower();
      while (true) {
        const tok = peek();
        if (tok?.type === "op" && (tok.value === "*" || tok.value === "/")) {
          consume();
          const right = parsePower();
          if (tok.value === "/") {
            if (Math.abs(right) < 1e-12) {
              throw new Error("Không thể chia cho 0");
            }
            left = left / right;
          } else {
            left = left * right;
          }
        } else {
          break;
        }
      }
      return left;
    }

    function parsePower(): number {
      const base = parseUnary();
      const tok = peek();
      if (tok?.type === "op" && tok.value === "^") {
        consume();
        const exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary(): number {
      const tok = peek();
      if (tok?.type === "op" && tok.value === "-") {
        consume();
        return -parseUnary();
      }
      if (tok?.type === "op" && tok.value === "+") {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary(): number {
      const tok = peek();
      if (!tok) {
        throw new Error("Biểu thức kết thúc đột ngột");
      }

      if (tok.type === "num") {
        consume();
        return tok.value;
      }

      if (tok.type === "lparen") {
        consume();
        const val = parseComparison();
        if (peek()?.type !== "rparen") {
          throw new Error("Thiếu dấu đóng ngoặc ')'");
        }
        consume();
        return val;
      }

      if (tok.type === "id") {
        consume();
        const name = tok.value;
        if (peek()?.type === "lparen") {
          consume();
          const args: number[] = [];
          if (peek()?.type !== "rparen") {
            args.push(parseComparison());
            while (peek()?.type === "comma") {
              consume();
              args.push(parseComparison());
            }
          }
          if (peek()?.type !== "rparen") {
            throw new Error(`Thiếu dấu ')' cho hàm ${name}`);
          }
          consume();
          return callFn(name.toLowerCase(), args);
        }
        if (name in variables) {
          return variables[name];
        }
        throw new Error(`Biến chưa có giá trị: '${name}'`);
      }

      throw new Error("Cú pháp biểu thức không hợp lệ");
    }

    function callFn(fn: string, args: number[]): number {
      switch (fn) {
        case "round":
          if (args.length < 1) throw new Error("round() cần ít nhất 1 tham số");
          if (args.length === 2) {
            const factor = Math.pow(10, args[1]);
            return Math.round(args[0] * factor) / factor;
          }
          return Math.round(args[0]);
        case "ceil":
          if (args.length !== 1) throw new Error("ceil() cần 1 tham số");
          return Math.ceil(args[0]);
        case "floor":
          if (args.length !== 1) throw new Error("floor() cần 1 tham số");
          return Math.floor(args[0]);
        case "abs":
          if (args.length !== 1) throw new Error("abs() cần 1 tham số");
          return Math.abs(args[0]);
        case "min":
          if (args.length < 1) throw new Error("min() cần ít nhất 1 tham số");
          return Math.min(...args);
        case "max":
          if (args.length < 1) throw new Error("max() cần ít nhất 1 tham số");
          return Math.max(...args);
        case "if":
          if (args.length !== 3) throw new Error("if(điều_kiện, đúng, sai) cần 3 tham số");
          return args[0] !== 0 ? args[1] : args[2];
        default:
          throw new Error(`Hàm không hỗ trợ: ${fn}()`);
      }
    }

    const result = parseComparison();
    if (pos < tokens.length) {
      throw new Error("Còn dư ký tự không hợp lệ cuối biểu thức");
    }
    if (!Number.isFinite(result)) {
      throw new Error("Kết quả không xác định (Infinity / NaN)");
    }

    return { ok: true, value: result };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Lỗi biểu thức",
    };
  }
}
