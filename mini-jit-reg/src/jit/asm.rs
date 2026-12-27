/**
 * アセンブリを機械語に変換するための構造体
 * 
 * 機械語を後ろに足していく。各命令のバイト列は x64.rs で作る
 * */ 

use super::x64::JMP_PLACEHOLDER;
pub struct Assembler {
    code: Vec<u8>,
    labels: Vec<usize>, // 各命令の機械語が何バイト目から始まるか
    jumps: Vec<Jump>    // ジャンプ命令はコンパイル後にオフセットを埋める必要がある
}

struct Jump {
    placeholder_addr: usize,
    target_vm_op: usize,
}

impl Assembler {
    pub fn new() -> Assembler {
        Assembler { 
            code: Vec::new(),
            labels: Vec::new(),
            jumps: Vec::new()
        }
    }

    pub fn finish(mut self) -> Vec<u8> {
        for jump in std::mem::take(&mut self.jumps) {
            self.fill_placeholder(jump);
        }
        self.code
    }

    pub fn begin_instr(&mut self) {
        self.labels.push(self.code.len());
    }

    pub fn link_jump(&mut self, target_vm_op: usize) {
        let placeholder_addr = self.code.len() - JMP_PLACEHOLDER.len();
        self.jumps.push(Jump { placeholder_addr, target_vm_op })
    }

    fn fill_placeholder(&mut self, jump: Jump) {
        let from = jump.placeholder_addr + JMP_PLACEHOLDER.len();
        let to = self.labels[jump.target_vm_op];
        let dist = to as i32 - from as i32; // 負もあり得る
        self.code[jump.placeholder_addr..from].copy_from_slice(&dist.to_le_bytes());
    }

    pub fn emit(&mut self, instrs: &[Vec<u8>]) {
        self.code.extend(instrs.concat());
    }
}
