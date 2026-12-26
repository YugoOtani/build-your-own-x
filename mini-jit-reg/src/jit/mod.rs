mod asm;
pub mod memory;
mod x64;

use crate::bytecode::{Function, Instr};
use crate::value::Value;
use asm::Assembler;
use memory::ExecutableMemory;
use x64::{Reg::Rax, *};

// VM のレジスタの先頭を受け取り、次に VM が実行する命令の番号を返す
type EntryPoint = extern "C" fn(*mut Value) -> usize;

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
        Instr::Add { dst, a, b } => {
            asm.emit(&[
                load(Rax, a),    // rax = a
                add(Rax, b),     // rax += b
                store(dst, Rax), // dst = rax
            ]);
        }
        // ここから先は VM に任せる
        Instr::Call { .. } | Instr::Return { .. } => asm.emit(&[exit(pc)]),
        other => todo!("{other:?}"),
    }
}