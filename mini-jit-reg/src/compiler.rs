use crate::bytecode::{Function, Instr};
use crate::syntax::ast::{BinaryOp, Expr, FnDecl, Program, Stmt};
use crate::syntax::parser::parse;
use crate::value::Value;

const PRINT: &str = "print"; // 最初から用意してある関数
const UNKNOWN: u32 = u32::MAX; // まだ決まっていない跳び先
const MAIN: &str = "main"; // 関数の外に書いた文
const FIRST_FUNCTION: usize = 1; // 0番は MAIN

pub fn compile(source: &str) -> Result<Vec<Function>, String> {
    let Program { functions, body } = parse(source)?;
    let main = compile_function(MAIN, &[], &body, &functions)?;
    let mut compiled = vec![main];
    for decl in &functions {
        compiled.push(compile_function(&decl.name, &decl.params, &decl.body, &functions)?);
    }
    Ok(compiled)
}

fn compile_function(
    name: &str,
    params: &[String],
    body: &[Stmt],
    functions: &[FnDecl],
) -> Result<Function, String> {
    let mut compiler = FunctionCompiler::new(functions);
    for param in params {
        let register = compiler.allocate()?;
        compiler.variables.push((param.clone(), register));
    }
    compiler.block(body)?;
    compiler.return_nil()?; // return を書かずに終わったとき
    Ok(Function { name: name.to_string(), code: compiler.code })
}

// 関数1つ分の命令列を作る
struct FunctionCompiler<'a> {
    functions: &'a [FnDecl], // 呼び出せる関数
    code: Vec<Instr>,
    variables: Vec<(String, u8)>, // 変数の名前と、入っているレジスタ
    next_register: usize,         // 次に空いているレジスタ
}

impl FunctionCompiler<'_> {
    fn new(functions: &[FnDecl]) -> FunctionCompiler<'_> {
        FunctionCompiler { functions, code: Vec::new(), variables: Vec::new(), next_register: 0 }
    }

    // 中で作った変数は、抜けるときに消す
    fn block(&mut self, body: &[Stmt]) -> Result<(), String> {
        let saved_variables = self.variables.len();
        let saved_register = self.next_register;
        for stmt in body {
            self.statement(stmt)?;
        }
        self.variables.truncate(saved_variables);
        self.next_register = saved_register;
        Ok(())
    }

    fn statement(&mut self, stmt: &Stmt) -> Result<(), String> {
        match stmt {
            Stmt::Let { name, value } => {
                let register = self.allocate()?;
                self.expression_to(value, register)?;
                self.variables.push((name.clone(), register));
            }
            Stmt::Assign { name, value } => {
                let register = self.variable(name)?;
                self.expression_to(value, register)?;
            }
            Stmt::If { cond, then_body, else_body } => {
                let to_else = self.jump_if_false(cond)?;
                self.block(then_body)?;
                let to_end = self.emit_jump(Instr::Jump { target: UNKNOWN });
                self.land_here(to_else);
                self.block(else_body)?;
                self.land_here(to_end);
            }
            Stmt::While { cond, body } => {
                let top = self.code.len() as u32;
                let to_end = self.jump_if_false(cond)?;
                self.block(body)?;
                self.emit(Instr::Jump { target: top });
                self.land_here(to_end);
            }
            Stmt::Return(value) => {
                let saved = self.next_register;
                let src = self.operand(value)?;
                self.emit(Instr::Return { src });
                self.next_register = saved;
            }
            Stmt::Expr(expr) => {
                let saved = self.next_register;
                self.operand(expr)?;
                self.next_register = saved; // 値は使わないので、すぐ返す
            }
        }
        Ok(())
    }

    // 条件が偽なら跳ぶ。跳び先は、あとで land_here で決める
    fn jump_if_false(&mut self, cond: &Expr) -> Result<usize, String> {
        let saved = self.next_register;
        let cond = self.operand(cond)?;
        self.next_register = saved;
        Ok(self.emit_jump(Instr::JumpIfFalse { cond, target: UNKNOWN }))
    }

    // ジャンプを置き、その命令の番号を返す
    fn emit_jump(&mut self, jump: Instr) -> usize {
        self.emit(jump);
        self.code.len() - 1
    }

    // jump 番のジャンプの跳び先を、次に置く命令にする
    fn land_here(&mut self, jump: usize) {
        let here = self.code.len() as u32;
        match &mut self.code[jump] {
            Instr::Jump { target } | Instr::JumpIfFalse { target, .. } => *target = here,
            other => unreachable!("{other:?} はジャンプではない"),
        }
    }

    fn return_nil(&mut self) -> Result<(), String> {
        let src = self.allocate()?;
        self.emit(Instr::LoadConst { dst: src, value: Value::NIL });
        self.emit(Instr::Return { src });
        Ok(())
    }

    // 式の値を dst に入れる。途中で使ったレジスタは、最後に返す
    fn expression_to(&mut self, expr: &Expr, dst: u8) -> Result<(), String> {
        let saved = self.next_register;
        match expr {
            Expr::Const(value) => self.emit(Instr::LoadConst { dst, value: *value }),
            Expr::Var(name) => {
                let src = self.variable(name)?;
                self.emit(Instr::Move { dst, src });
            }
            Expr::Not(value) => {
                let src = self.operand(value)?;
                self.emit(Instr::Not { dst, src });
            }
            Expr::Binary { op: BinaryOp::And, left, right } => self.and(left, right, dst)?,
            Expr::Binary { op: BinaryOp::Or, left, right } => self.or(left, right, dst)?,
            Expr::Binary { op, left, right } => {
                let a = self.operand(left)?;
                let b = self.operand(right)?;
                self.binary(*op, dst, a, b);
            }
            Expr::Call { name, args } => self.call(name, args, dst)?,
        }
        self.next_register = saved;
        Ok(())
    }

    // 左が偽なら、右を飛ばす
    fn and(&mut self, left: &Expr, right: &Expr, dst: u8) -> Result<(), String> {
        let result = self.allocate()?; // 右で dst を読むかもしれないので、別に計算する
        self.expression_to(left, result)?;
        let to_end = self.emit_jump(Instr::JumpIfFalse { cond: result, target: UNKNOWN });
        self.expression_to(right, result)?;
        self.land_here(to_end);
        self.emit(Instr::Move { dst, src: result });
        Ok(())
    }

    // 左が偽なら右へ。真なら、右を飛ばす
    fn or(&mut self, left: &Expr, right: &Expr, dst: u8) -> Result<(), String> {
        let result = self.allocate()?;
        self.expression_to(left, result)?;
        let to_right = self.emit_jump(Instr::JumpIfFalse { cond: result, target: UNKNOWN });
        let to_end = self.emit_jump(Instr::Jump { target: UNKNOWN });
        self.land_here(to_right);
        self.expression_to(right, result)?;
        self.land_here(to_end);
        self.emit(Instr::Move { dst, src: result });
        Ok(())
    }

    fn call(&mut self, name: &str, args: &[Expr], dst: u8) -> Result<(), String> {
        if let Some(index) = self.functions.iter().position(|decl| decl.name == name) {
            return self.call_function(index, args, dst);
        }
        match (name, args) {
            (PRINT, [value]) => {
                let src = self.operand(value)?;
                self.emit(Instr::Print { src });
                self.emit(Instr::LoadConst { dst, value: Value::NIL }); // print の値は nil
                Ok(())
            }
            _ => Err(format!("関数 {name} がありません")),
        }
    }

    // 引数を、空いているレジスタに順に並べて呼ぶ
    fn call_function(&mut self, index: usize, args: &[Expr], dst: u8) -> Result<(), String> {
        let FnDecl { name, params, .. } = &self.functions[index];
        let (expected, found) = (params.len(), args.len());
        if expected != found {
            return Err(format!("{name} の引数は{expected}個ですが、{found}個渡しています"));
        }
        let first_arg = self.allocate()?;
        self.next_register = first_arg as usize; // 引数がないこともあるので、番号だけもらって返す
        for arg in args {
            let register = self.allocate()?;
            self.expression_to(arg, register)?;
        }
        let function = (FIRST_FUNCTION + index) as u16;
        self.emit(Instr::Call { dst, function, first_arg });
        Ok(())
    }

    // 式の値が入ったレジスタの番号を返す
    fn operand(&mut self, expr: &Expr) -> Result<u8, String> {
        // 変数なら、入っている場所をそのまま使う
        if let Expr::Var(name) = expr {
            return self.variable(name);
        }
        let register = self.allocate()?;
        self.expression_to(expr, register)?;
        Ok(register)
    }

    // 同じ名前があれば、あとで作ったほうを使う
    fn variable(&self, name: &str) -> Result<u8, String> {
        let found = self.variables.iter().rev().find(|(variable, _)| variable == name);
        found.map(|(_, register)| *register).ok_or(format!("変数 {name} がありません"))
    }

    fn binary(&mut self, op: BinaryOp, dst: u8, a: u8, b: u8) {
        match op {
            BinaryOp::Add => self.emit(Instr::Add { dst, a, b }),
            BinaryOp::Subtract => self.emit(Instr::Sub { dst, a, b }),
            BinaryOp::Multiply => self.emit(Instr::Mul { dst, a, b }),
            BinaryOp::Divide => self.emit(Instr::Div { dst, a, b }),
            BinaryOp::Modulo => self.emit(Instr::Mod { dst, a, b }),
            BinaryOp::Equal => self.emit(Instr::Eq { dst, a, b }),
            BinaryOp::NotEqual => {
                self.emit(Instr::Eq { dst, a, b });
                self.emit(Instr::Not { dst, src: dst });
            }
            BinaryOp::Less => self.emit(Instr::Lt { dst, a, b }),
            BinaryOp::LessEqual => self.emit(Instr::Le { dst, a, b }),
            BinaryOp::Greater => self.emit(Instr::Lt { dst, a: b, b: a }), // a > b は b < a
            BinaryOp::GreaterEqual => self.emit(Instr::Le { dst, a: b, b: a }),
            BinaryOp::And | BinaryOp::Or => unreachable!("expression_to で処理する"),
        }
    }

    fn allocate(&mut self) -> Result<u8, String> {
        let register = u8::try_from(self.next_register);
        self.next_register += 1;
        register.map_err(|_| "1つの関数で使う変数が多すぎます".to_string())
    }

    fn emit(&mut self, instr: Instr) {
        self.code.push(instr);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vm::{Vm, VmError};

    // VM だけの結果と、JIT から始めた結果が同じことも確かめる
    fn eval(source: &str) -> Result<Value, VmError> {
        let functions = compile(source).unwrap();
        let by_vm = Vm::new().run(&functions, &[]);
        let by_jit = Vm::new().run_with_jit(&functions, &[]);
        assert_eq!(by_vm, by_jit, "{source}");
        by_vm
    }

    fn n(value: i64) -> Value {
        Value::from_int(value).unwrap()
    }

    #[test]
    fn precedence() {
        assert_eq!(eval("return 1 + 2 * 3"), Ok(n(7)));
        assert_eq!(eval("return (1 + 2) * 3"), Ok(n(9)));
        assert_eq!(eval("return 10 - 2 - 3"), Ok(n(5)));
        assert_eq!(eval("return -2 * 3 % 4"), Ok(n(-2)));
        assert_eq!(eval("return not 1 == 2 and 3 >= 3"), Ok(Value::TRUE));
        assert_eq!(eval("return true or false and false"), Ok(Value::TRUE));
    }

    #[test]
    fn loops_and_scopes() {
        let source = "
            let s = 0
            let i = 1
            while i <= 100 do
              let doubled = i + i
              if i % 2 == 0 then s = s + doubled else s = s - 1 end
              i = i + 1
            end
            return s";
        assert_eq!(eval(source), Ok(n(5050)));
    }

    #[test]
    fn functions() {
        let source = "
            return gcd(48, 18) + nothing_is_nil()

            fn gcd(a, b)
              if b == 0 then return a end
              return gcd(b, a % b)
            end

            fn nothing_is_nil()
              if nothing() == nil then return 1 end
              return 0
            end

            fn nothing()
            end";
        assert_eq!(eval(source), Ok(n(7)));
    }

    #[test]
    fn assignment_reads_old_value() {
        assert_eq!(eval("let x = true\n x = false or x\n return x"), Ok(Value::TRUE));
        assert_eq!(eval("let x = 3\n x = x * x - x\n return x"), Ok(n(6)));
    }

    #[test]
    fn runtime_errors() {
        assert_eq!(eval("return 1 % 0"), Err(VmError::DivideByZero));
        assert_eq!(eval("return 1 + true"), Err(VmError::TypeMismatch));
        assert_eq!(eval("if 1 then end"), Err(VmError::TypeMismatch));
        assert_eq!(eval("return 4000000000 * 4000000000"), Err(VmError::IntOverflow));
    }

    #[test]
    fn compile_errors() {
        let cases = [
            ("let x = 1\nlet = 2", "2行目: 名前 が来るはずのところに、= があります"),
            ("let x = 1 let y = 2", "1行目: 改行 が来るはずのところに、let があります"),
            ("1 = 2", "1行目: = の左に置けるのは、変数だけです"),
            ("print(y)", "変数 y がありません"),
            ("f()", "関数 f がありません"),
            ("fn f(a) end\nf()", "f の引数は1個ですが、0個渡しています"),
        ];
        for (source, message) in cases {
            assert_eq!(compile(source).err().as_deref(), Some(message));
        }
    }
}
