/**
 * Safe recursive-descent Boolean expression parser (ZERO eval / new Function).
 * Accepts strictly: A-Z (case-insensitive normalized to A-Z), 0, 1, +, *, ', !, (, ).
 * Supports explicit '*' AND as well as standard DLD implicit juxtaposition (e.g. A'B + AB').
 */

export type BooleanAst =
  | { kind: 'CONST'; value: 0 | 1 }
  | { kind: 'VAR'; name: string }
  | { kind: 'NOT'; operand: BooleanAst }
  | { kind: 'AND'; left: BooleanAst; right: BooleanAst }
  | { kind: 'OR'; left: BooleanAst; right: BooleanAst };

type Token =
  | { type: 'VAR'; value: string }
  | { type: 'CONST'; value: 0 | 1 }
  | { type: 'OR' }
  | { type: 'AND' }
  | { type: 'PRIME' }
  | { type: 'BANG' }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' };

export const ALLOWED_BOOLEAN_PATTERN = /^[A-Za-z01+*'!()\s]+$/;
export const MAX_BOOLEAN_EXPRESSION_LENGTH = 512;
export const MAX_BOOLEAN_AST_DEPTH = 64;

export function isValidBooleanTokenStream(expression: string): boolean {
  const trimmed = expression.trim();
  if (!trimmed || trimmed.length > MAX_BOOLEAN_EXPRESSION_LENGTH) return false;
  return ALLOWED_BOOLEAN_PATTERN.test(trimmed);
}

function tokenizeBoolean(expression: string): Token[] {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Boolean expression is empty.');
  }
  if (trimmed.length > MAX_BOOLEAN_EXPRESSION_LENGTH) {
    throw new Error(
      `Boolean expression exceeds ${MAX_BOOLEAN_EXPRESSION_LENGTH} character limit.`,
    );
  }

  const tokens: Token[] = [];
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (/\s/.test(ch)) continue;

    if (ch >= 'A' && ch <= 'Z') {
      tokens.push({ type: 'VAR', value: ch });
    } else if (ch >= 'a' && ch <= 'z') {
      tokens.push({ type: 'VAR', value: ch.toUpperCase() });
    } else if (ch === '0' || ch === '1') {
      tokens.push({ type: 'CONST', value: ch === '1' ? 1 : 0 });
    } else if (ch === '+') {
      tokens.push({ type: 'OR' });
    } else if (ch === '*') {
      tokens.push({ type: 'AND' });
    } else if (ch === "'") {
      tokens.push({ type: 'PRIME' });
    } else if (ch === '!') {
      tokens.push({ type: 'BANG' });
    } else if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
    } else if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
    } else {
      throw new Error(`Disallowed character "${ch}" in Boolean expression.`);
    }
  }

  return tokens;
}

class BooleanRecursiveParser {
  private pos = 0;
  private depth = 0;
  private readonly tokens: Token[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private enterDepth() {
    this.depth += 1;
    if (this.depth > MAX_BOOLEAN_AST_DEPTH) {
      throw new Error(
        `Boolean expression exceeds max nesting depth of ${MAX_BOOLEAN_AST_DEPTH}.`,
      );
    }
  }

  private exitDepth() {
    this.depth = Math.max(0, this.depth - 1);
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    this.pos += 1;
    return tok;
  }

  parse(): BooleanAst {
    const expr = this.parseOr();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing token in Boolean expression.');
    }
    return expr;
  }

  private parseOr(): BooleanAst {
    let left = this.parseAnd();
    while (this.peek()?.type === 'OR') {
      this.consume();
      const right = this.parseAnd();
      left = { kind: 'OR', left, right };
    }
    return left;
  }

  private canStartFactor(tok: Token | undefined): boolean {
    if (!tok) return false;
    return (
      tok.type === 'VAR' ||
      tok.type === 'CONST' ||
      tok.type === 'BANG' ||
      tok.type === 'LPAREN'
    );
  }

  private parseAnd(): BooleanAst {
    let left = this.parseUnary();
    while (true) {
      const next = this.peek();
      if (next?.type === 'AND') {
        this.consume();
        const right = this.parseUnary();
        left = { kind: 'AND', left, right };
      } else if (this.canStartFactor(next)) {
        // Implicit AND juxtaposition (e.g. A'B or A(B+C))
        const right = this.parseUnary();
        left = { kind: 'AND', left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): BooleanAst {
    if (this.peek()?.type === 'BANG') {
      this.consume();
      this.enterDepth();
      try {
        return { kind: 'NOT', operand: this.parseUnary() };
      } finally {
        this.exitDepth();
      }
    }
    return this.parsePostfix();
  }

  private parsePostfix(): BooleanAst {
    let node = this.parsePrimary();
    while (this.peek()?.type === 'PRIME') {
      this.consume();
      node = { kind: 'NOT', operand: node };
    }
    return node;
  }

  private parsePrimary(): BooleanAst {
    const tok = this.peek();
    if (!tok) {
      throw new Error('Unexpected end of Boolean expression.');
    }

    if (tok.type === 'CONST') {
      this.consume();
      return { kind: 'CONST', value: tok.value };
    }

    if (tok.type === 'VAR') {
      this.consume();
      return { kind: 'VAR', name: tok.value };
    }

    if (tok.type === 'LPAREN') {
      this.consume();
      this.enterDepth();
      try {
        const inner = this.parseOr();
        const close = this.peek();
        if (close?.type !== 'RPAREN') {
          throw new Error('Missing closing parenthesis ")" in Boolean expression.');
        }
        this.consume();
        return inner;
      } finally {
        this.exitDepth();
      }
    }

    throw new Error(`Unexpected token "${tok.type}" in Boolean expression.`);
  }
}

export function parseBooleanExpression(expression: string): BooleanAst {
  const tokens = tokenizeBoolean(expression);
  const parser = new BooleanRecursiveParser(tokens);
  return parser.parse();
}

export function extractBooleanVariables(ast: BooleanAst): string[] {
  const vars = new Set<string>();
  const walk = (node: BooleanAst) => {
    switch (node.kind) {
      case 'VAR':
        vars.add(node.name);
        break;
      case 'NOT':
        walk(node.operand);
        break;
      case 'AND':
      case 'OR':
        walk(node.left);
        walk(node.right);
        break;
      default:
        break;
    }
  };
  walk(ast);
  return Array.from(vars).sort();
}

export function evaluateBooleanAst(
  ast: BooleanAst,
  env: Record<string, 0 | 1>,
): 0 | 1 {
  switch (ast.kind) {
    case 'CONST':
      return ast.value;
    case 'VAR':
      return env[ast.name] ?? 0;
    case 'NOT':
      return evaluateBooleanAst(ast.operand, env) === 1 ? 0 : 1;
    case 'AND':
      return evaluateBooleanAst(ast.left, env) === 1 &&
        evaluateBooleanAst(ast.right, env) === 1
        ? 1
        : 0;
    case 'OR':
      return evaluateBooleanAst(ast.left, env) === 1 ||
        evaluateBooleanAst(ast.right, env) === 1
        ? 1
        : 0;
  }
}
