use crate::bytecode::{Function, Instr};
use crate::value::Value;
use crate::jit;

const MAX_REGISTERS: usize = 64 * 1024;
// 1フレームあたりのレジスタ個数の最大値.
const MAX_REGISTERS_PER_CALL: usize = 256; // u8
const MAX_FRAMES: usize = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum VmError {
    TypeMismatch,
    IntOverflow,
    DivideByZero,
    StackOverflow, // レジスタの個数が足りない
}

pub struct Vm {
    registers: Box<[Value]>,
    frames: Vec<Frame>,
}

struct Frame {
    function: usize,  // 実行中の関数の番号
    pc: usize,        // 次に実行する命令
    base: usize,      // この呼び出しの r0 が、レジスタ全体の何番目か
    return_to: usize, // 戻り値を入れる、呼び出し元のレジスタ（全体での番号）
}


impl Vm {
    pub fn new() -> Vm {
        // 再確保でアドレスが変わらないようにする
        let registers = vec![Value::NIL; MAX_REGISTERS].into_boxed_slice();
        Vm { registers, frames: Vec::new() }
    }

    pub fn run(&mut self, functions: &[Function], args: &[Value]) -> Result<Value, VmError> {
        self.prepare(args);
        self.resume(functions)
    }

    fn prepare(&mut self, args: &[Value]) {
        self.registers[..args.len()].copy_from_slice(args);
        self.frames.clear();
        self.frames.push(Frame { function: 0, pc: 0, base: 0, return_to: 0 });
    }

    pub fn run_with_jit(
        &mut self,
        functions: &[Function],
        args: &[Value],
    ) -> Result<Value, VmError> {
        self.prepare(args);
        let code = jit::compile(&functions[0]);
        let next_pc = code.run(&mut self.registers);
        self.current_frame().pc = next_pc;
        self.resume(functions)
    }

    fn resume(&mut self, functions: &[Function]) -> Result<Value, VmError> {
        loop {
            let frame = self.current_frame();
            let instr = functions[frame.function].code[frame.pc];
            frame.pc += 1;
            match instr {
                Instr::LoadInt { dst, value } => {
                    self.write(dst, int(value as i64)?);
                }
                Instr::LoadConst { dst, value } => self.write(dst, value),
                Instr::Move { dst, src } => self.write(dst, self.read(src)),
                Instr::Add { dst, a, b } => {
                    let sum = add(self.read(a), self.read(b))?;
                    self.write(dst, sum);
                }
                Instr::Sub { dst, a, b } => {
                    let result = sub(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Mul { dst, a, b } => {
                    let result = mul(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Div { dst, a, b } => {
                    let result = div(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Mod { dst, a, b } => {
                    let result = modulo(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Eq { dst, a, b } => {
                    let result = self.read(a) == self.read(b);
                    self.write(dst, Value::from_bool(result));
                }
                Instr::Lt { dst, a, b } => {
                    let result = lt(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Le { dst, a, b } => {
                    let result = le(self.read(a), self.read(b))?;
                    self.write(dst, result);
                }
                Instr::Not { dst, src } => {
                    let value = expect_bool(self.read(src))?;
                    self.write(dst, Value::from_bool(!value));
                }
                Instr::JumpIfFalse { cond, target } => {
                    let holds = expect_bool(self.read(cond))?;
                    if !holds {
                        self.current_frame().pc = target as usize;
                    }
                }
                Instr::Jump { target } => self.current_frame().pc = target as usize,
                Instr::Call { dst, function, first_arg } => {
                    let base = self.index(first_arg);
                    let return_to = self.index(dst);
                    self.check_room(base)?;
                    self.frames.push(Frame { function: function as usize, pc: 0, base, return_to });
                }
                Instr::Return { src } => {
                    let result = self.read(src);
                    let finished = self.frames.pop().unwrap();
                    if self.frames.is_empty() {
                        return Ok(result);
                    }
                    self.registers[finished.return_to] = result;
                }
                Instr::Print { src } => println!("{:?}", self.read(src)),
            }
        }
    }

    fn check_room(&self, base: usize) -> Result<(), VmError> {
        let has_registers = base + MAX_REGISTERS_PER_CALL <= MAX_REGISTERS;
        let has_frames = self.frames.len() < MAX_FRAMES;
        if has_registers && has_frames { Ok(()) } else { Err(VmError::StackOverflow) }
    }

    fn read(&self, register: u8) -> Value {
        self.registers[self.index(register)] 
    }

    fn write(&mut self, register: u8, value: Value) {
        let index = self.index(register);
        self.registers[index] = value;
    }

    fn index(&self, register: u8) -> usize {
        self.frames.last().unwrap().base + register as usize
    }

    fn current_frame(&mut self) -> &mut Frame {
        self.frames.last_mut().unwrap()
    }
}

fn int(n: i64) -> Result<Value, VmError> {
    Value::from_int(n).ok_or(VmError::IntOverflow)
}

fn expect_int(value: Value) -> Result<i64, VmError> {
    value.as_int().ok_or(VmError::TypeMismatch)
}

fn expect_bool(value: Value) -> Result<bool, VmError> {
    value.as_bool().ok_or(VmError::TypeMismatch)
}

fn add(a: Value, b: Value) -> Result<Value, VmError> {
    int(expect_int(a)? + expect_int(b)?) // 63ビット同士なのでホスト言語側ではオーバーフローしない
}

fn le(a: Value, b: Value) -> Result<Value, VmError> {
    Ok(Value::from_bool(expect_int(a)? <= expect_int(b)?))
}

fn lt(a: Value, b: Value) -> Result<Value, VmError> {
    Ok(Value::from_bool(expect_int(a)? < expect_int(b)?))
}

fn sub(a: Value, b: Value) -> Result<Value, VmError> {
    int(expect_int(a)? - expect_int(b)?)
}

// 掛け算は i64 からもはみ出すことがあるので、そこも確かめる
fn mul(a: Value, b: Value) -> Result<Value, VmError> {
    let product = expect_int(a)?.checked_mul(expect_int(b)?);
    int(product.ok_or(VmError::IntOverflow)?)
}

fn div(a: Value, b: Value) -> Result<Value, VmError> {
    let quotient = expect_int(a)?.checked_div(expect_int(b)?);
    int(quotient.ok_or(VmError::DivideByZero)?)
}

fn modulo(a: Value, b: Value) -> Result<Value, VmError> {
    let remainder = expect_int(a)?.checked_rem(expect_int(b)?); 
    int(remainder.ok_or(VmError::DivideByZero)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{jit::compile, programs};

    fn n(value: i64) -> Value {
        Value::from_int(value).unwrap()
    }

    // 機械語だけを動かし、戻ってきた命令の番号とレジスタを返す
    // 同じところで止まっているかチェックするため
    fn run(function: Function, args: &[Value]) -> (usize, Vec<Value>) {
        let mut registers = vec![Value::NIL; 256];
        registers[..args.len()].copy_from_slice(args);
        let next_pc = compile(&function).run(&mut registers);
        (next_pc, registers)
    }

    #[test]
    fn runs_the_whole_loop() {
        let (next_pc, registers) = run(programs::sum(), &[n(100)]);
        assert_eq!(next_pc, 8); // Return まで進んだ
        assert_eq!(registers[1], n(5050));
    }

    #[test]
    fn exits_before_changing_registers() {
        let max = n((1 << 62) - 1);
        for args in [[Value::TRUE, n(1)], [n(1), Value::NIL], [max, n(1)]] {
            let (next_pc, registers) = run(programs::add(), &args);
            assert_eq!(next_pc, 0); // Add の手前で戻った
            assert_eq!(registers[..2], args);
        }
    }

    #[test]
    fn exits_when_condition_is_not_bool() {
        let code = vec![
            Instr::JumpIfFalse { cond: 0, target: 1 },
            Instr::Return { src: 0 },
        ];
        let (next_pc, _) = run(Function { name: "not_bool".to_string(), code }, &[n(1)]);
        assert_eq!(next_pc, 0);
    }

}