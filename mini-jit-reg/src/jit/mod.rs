mod asm;
pub mod memory;
mod x64;

use crate::bytecode::{Function, Instr};
use crate::jit::x64::Reg::{Rax, Rcx};
use crate::jit::x64::{
    add, cmovle, cmp, cmp_u8, return_to_vm, je, je_over, jmp, jno_over, load, mov_u32, mov_u64, store, test_bits
};
use crate::value::{NOT_INT_BIT, Value};
use asm::Assembler;
use memory::ExecutableMemory;

// VM のレジスタの先頭を受け取り、次に VM が実行する命令の番号を返す
type EntryPoint = extern "C" fn(*mut Value) -> usize;

const TRUE: u8 = Value::TRUE.bits() as u8;
const FALSE: u8 = Value::FALSE.bits() as u8;

// 1つの関数を訳したもの
pub struct JitCode {
    memory: ExecutableMemory,
}

impl JitCode {
    pub fn run(&self, registers: &mut [Value]) -> usize {
        // 命令は r0〜r255 を直接読み書きするので、その分は必ず要る
        assert!(registers.len() >= 256);
        let entry: EntryPoint = unsafe { std::mem::transmute(self.memory.address()) };
        entry(registers.as_mut_ptr())
    }
}

pub fn compile(function: &Function) -> JitCode {
    let code = translate(function);
    JitCode { memory: ExecutableMemory::new(&code) }
}

// バイトコード → 機械語
pub fn translate(function: &Function) -> Vec<u8> {
    let mut asm = Assembler::new();
    for (pc, instr) in function.code.iter().enumerate() {
        asm.begin_instr();
        translate_instr(&mut asm, pc, *instr);
    }
    asm.finish()
}

fn translate_instr(asm: &mut Assembler, pc: usize, instr: Instr) {
    match instr {
        Instr::LoadInt { dst, value } => {
            let value = Value::from_int(value as i64).unwrap();
            asm.emit(&[
                mov_u64(Rax, value.bits()), // rax = value
                store(dst, Rax),            // dst = rax
            ]);
        }
        Instr::LoadConst { dst, value } => {
            asm.emit(&[mov_u64(Rax, value.bits()), store(dst, Rax)]);
        }
        Instr::Move { dst, src } => {
            asm.emit(&[load(Rax, src), store(dst, Rax)]);
        }
        Instr::Add { dst, a, b } => {
            asm.emit(&[
                exit_unless_int(a, pc),
                exit_unless_int(b, pc),
                load(Rax, a),    // rax = a
                add(Rax, b),     // rax += b
                exit_if_overflow(pc),
                store(dst, Rax), // dst = rax
            ]);
        }
        Instr::Le { dst, a, b } => {
            asm.emit(&[
                exit_unless_int(a, pc),
                exit_unless_int(b, pc),
                load(Rax, a),
                cmp(Rax, b),
                mov_u32(Rax, FALSE as u32),
                mov_u32(Rcx, TRUE as u32),
                cmovle(Rax, Rcx),
                store(dst, Rax),
            ]);
        }
        Instr::JumpIfFalse { cond, target } => {
            asm.emit(&[
                load(Rax, cond), 
                cmp_u8(Rax, FALSE), 
                je()]);
            asm.link_jump(target as usize);
            asm.emit(&[
                cmp_u8(Rax, TRUE),
                exit_unless_equal(pc)
            ])
        }
        Instr::Jump { target } => {
            asm.emit(&[jmp()]);
            asm.link_jump(target as usize);
        }
        // ここから先は VM に任せる
        Instr::Sub { .. }
        | Instr::Mul { .. }
        | Instr::Div { .. }
        | Instr::Mod { .. }
        | Instr::Eq { .. }
        | Instr::Lt { .. }
        | Instr::Not { .. }
        | Instr::Call { .. }
        | Instr::Return { .. }
        | Instr::Print { .. } => asm.emit(&[return_to_vm(pc)]),
    }
}

// VM のレジスタが整数でなければ、VM に戻る
fn exit_unless_int(register: u8, vm_ret_op: usize) -> Vec<u8> {
    // ビットが0なら「等しい」扱いになる
    [test_bits(register, NOT_INT_BIT), exit_unless_equal(vm_ret_op)].concat()
}

// 直前の比較が等しくなければ、VM に戻る
fn exit_unless_equal(vm_ret_op: usize) -> Vec<u8> {
    let ret = return_to_vm(vm_ret_op);
    [je_over(&ret), ret].concat()
}

// 直前の足し算があふれていたら、VM に戻る
fn exit_if_overflow(vm_ret_op: usize) -> Vec<u8> {
    let ret = return_to_vm(vm_ret_op);
    [jno_over(&ret), ret].concat()
}