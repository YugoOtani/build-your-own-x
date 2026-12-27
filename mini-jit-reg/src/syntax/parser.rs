use super::ast::{BinaryOp::{self, *}, Expr, FnDecl, Program, Stmt};
use super::lexer::{tokenize, Token, TokenKind::{self, *}};
use crate::value::Value;

// 演算子の強さ。大きいほど結合順位が高い
const LOWEST: u8 = 0;
const OR: u8 = 1;
const AND: u8 = 2;
const NOT: u8 = 3;
const COMPARE: u8 = 4;
const ADD: u8 = 5;
const MULTIPLY: u8 = 6;

fn precedence(op: BinaryOp) -> u8 {
    match op {
        Multiply | Divide | Modulo => MULTIPLY,
        Add | Subtract => ADD,
        Equal | NotEqual | Less | LessEqual | Greater | GreaterEqual => COMPARE,
        And => AND,
        Or => OR,
    }
}

pub fn parse(source: &str) -> Result<Program, String> {
    let tokens = tokenize(source)?;
    let mut parser = Parser { tokens, position: 0 };
    parser.program()
}

struct Parser {
    tokens: Vec<Token>,
    position: usize, // いま見ているトークン
}

impl Parser {
    fn program(&mut self) -> Result<Program, String> {
        let mut program = Program { functions: Vec::new(), body: Vec::new() };
        while *self.peek() != End {
            if *self.peek() == Keyword("fn") {
                program.functions.push(self.function(&program.functions)?);
            } else {
                program.body.push(self.statement()?);
            }
            self.expect(Newline)?;
        }
        Ok(program)
    }

    // fn 名前(引数, …) … end
    fn function(&mut self, others: &[FnDecl]) -> Result<FnDecl, String> {
        self.expect(Keyword("fn"))?;
        let name = self.name()?;
        if others.iter().any(|other| other.name == name) {
            return Err(self.error(&format!("関数 {name} は、もうあります")));
        }
        self.expect(Symbol("("))?;
        let params = self.comma_separated(|parser| parser.name())?;
        let body = self.block(&[Keyword("end")])?;
        self.expect(Keyword("end"))?;
        Ok(FnDecl { name, params, body })
    }

    // return 式（式がなければ nil）
    fn return_statement(&mut self) -> Result<Stmt, String> {
        self.expect(Keyword("return"))?;
        let has_value = ![Newline, Keyword("else"), Keyword("end")].contains(self.peek());
        let value = if has_value { self.expression(LOWEST)? } else { Expr::Const(Value::NIL) };
        Ok(Stmt::Return(value))
    }

    // ends のどれかが来るまで、文を集める。ends は読まずに残す
    fn block(&mut self, ends: &[TokenKind]) -> Result<Vec<Stmt>, String> {
        let mut body = Vec::new();
        self.accept(Newline);
        while !ends.contains(self.peek()) {
            body.push(self.statement()?);
            if !ends.contains(self.peek()) {
                self.expect(Newline)?;
            }
        }
        Ok(body)
    }

    fn statement(&mut self) -> Result<Stmt, String> {
        match self.peek() {
            Keyword("let") => self.let_statement(),
            Keyword("if") => self.if_statement(),
            Keyword("while") => self.while_statement(),
            Keyword("return") => self.return_statement(),
            _ => self.assign_or_expression(),
        }
    }

    // if 式 then … else … end（else はなくてもよい）
    fn if_statement(&mut self) -> Result<Stmt, String> {
        self.expect(Keyword("if"))?;
        let cond = self.expression(LOWEST)?;
        self.expect(Keyword("then"))?;
        let then_body = self.block(&[Keyword("else"), Keyword("end")])?;
        let has_else = self.accept(Keyword("else"));
        let else_body = if has_else { self.block(&[Keyword("end")])? } else { Vec::new() };
        self.expect(Keyword("end"))?;
        Ok(Stmt::If { cond, then_body, else_body })
    }

    // while 式 do … end
    fn while_statement(&mut self) -> Result<Stmt, String> {
        self.expect(Keyword("while"))?;
        let cond = self.expression(LOWEST)?;
        self.expect(Keyword("do"))?;
        let body = self.block(&[Keyword("end")])?;
        self.expect(Keyword("end"))?;
        Ok(Stmt::While { cond, body })
    }

    // let 名前 = 式
    fn let_statement(&mut self) -> Result<Stmt, String> {
        self.expect(Keyword("let"))?;
        let name = self.name()?;
        self.expect(Symbol("="))?;
        let value = self.expression(LOWEST)?;
        Ok(Stmt::Let { name, value })
    }

    // 式、または 名前 = 式
    fn assign_or_expression(&mut self) -> Result<Stmt, String> {
        let left = self.expression(LOWEST)?;
        if *self.peek() != Symbol("=") {
            return Ok(Stmt::Expr(left));
        }
        let Expr::Var(name) = left else {
            return Err(self.error("= の左に置けるのは、変数だけです"));
        };
        self.advance();
        let value = self.expression(LOWEST)?;
        Ok(Stmt::Assign { name, value })
    }

    fn name(&mut self) -> Result<String, String> {
        let Name(name) = self.peek().clone() else {
            return Err(self.unexpected("名前"));
        };
        self.advance();
        Ok(name)
    }
    fn unary(&mut self) -> Result<Expr, String> {
        if self.accept(Symbol("-")) {
            let zero = Expr::Const(Value::from_int(0).unwrap());
            let value = self.unary()?;
            return Ok(binary(Subtract, zero, value));
        }
        if self.accept(Keyword("not")) {
            let value = self.expression(NOT)?; 
            return Ok(Expr::Not(Box::new(value)));
        }
        self.primary()
    }

    fn primary(&mut self) -> Result<Expr, String> {
        let kind = self.peek().clone();
        let expr = match kind {
            Int(value) => Expr::Const(value),
            Keyword("true") => Expr::Const(Value::TRUE),
            Keyword("false") => Expr::Const(Value::FALSE),
            Keyword("nil") => Expr::Const(Value::NIL),
            Name(_) => return self.var_or_call(), // ← 追加
            Symbol("(") => return self.parenthesized(),
            _ => return Err(self.unexpected("式")),
        };
        self.advance();
        Ok(expr)
    }

    fn var_or_call(&mut self) -> Result<Expr, String> {
        let name = self.name()?;
        if !self.accept(Symbol("(")) {
            return Ok(Expr::Var(name));
        }
        let args = self.comma_separated(|parser| parser.expression(LOWEST))?;
        Ok(Expr::Call { name, args })
    }
    fn comma_separated<T>(
        &mut self,
        read: impl Fn(&mut Parser) -> Result<T, String>,
    ) -> Result<Vec<T>, String> {
        let mut items = Vec::new();
        while !self.accept(Symbol(")")) {
            if !items.is_empty() {
                self.expect(Symbol(","))?;
            }
            items.push(read(self)?);
        }
        Ok(items)
    }
    fn parenthesized(&mut self) -> Result<Expr, String> {
        self.expect(Symbol("("))?;
        let expr = self.expression(LOWEST)?;
        self.expect(Symbol(")"))?;
        Ok(expr)
    }

    fn peek(&self) -> &TokenKind {
        &self.tokens[self.position].kind
    }

    fn advance(&mut self) {
        self.position += 1;
    }

    fn accept(&mut self, kind: TokenKind) -> bool {
        let matches = *self.peek() == kind;
        if matches {
            self.advance();
        }
        matches
    }

    fn expect(&mut self, kind: TokenKind) -> Result<(), String> {
        let expected = kind.to_string();
        if self.accept(kind) { Ok(()) } else { Err(self.unexpected(&expected)) }
    }

    fn unexpected(&self, expected: &str) -> String {
        let found = self.peek();
        self.error(&format!("{expected} が来るはずのところに、{found} があります"))
    }

    fn error(&self, message: &str) -> String {
        let line = self.tokens[self.position].line;
        format!("{line}行目: {message}")
    }

    fn expression(&mut self, above: u8) -> Result<Expr, String> { // ← 変更：above を受け取る
        let mut left = self.unary()?;
        while let Some(op) = binary_op(self.peek()).filter(|op| precedence(*op) > above) { // ← 変更
            self.advance();
            let right = self.expression(precedence(op))?; // ← 変更：強い演算子の分も読んでもらう
            left = binary(op, left, right);
        }
        Ok(left)
    }
}

fn binary(op: BinaryOp, left: Expr, right: Expr) -> Expr {
    Expr::Binary { op, left: Box::new(left), right: Box::new(right) }
}

fn binary_op(kind: &TokenKind) -> Option<BinaryOp> {
    let op = match kind {
        Symbol("+") => Add,
        Symbol("-") => Subtract,
        Symbol("*") => Multiply,
        Symbol("/") => Divide,
        Symbol("%") => Modulo,
        Symbol("==") => Equal,
        Symbol("!=") => NotEqual,
        Symbol("<") => Less,
        Symbol("<=") => LessEqual,
        Symbol(">") => Greater,
        Symbol(">=") => GreaterEqual,
        Keyword("and") => And,
        Keyword("or") => Or,
        _ => return None,
    };
    Some(op)
}