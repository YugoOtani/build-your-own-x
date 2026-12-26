/**
 * アセンブリを機械語に変換するための構造体
 * 
 * 機械語を後ろに足していく。各命令のバイト列は x64.rs で作る
 * */ 
pub struct Assembler {
    code: Vec<u8>,
}

impl Assembler {
    pub fn new() -> Assembler {
        Assembler { code: Vec::new() }
    }

    pub fn finish(self) -> Vec<u8> {
        self.code
    }

    pub fn emit(&mut self, instrs: &[Vec<u8>]) {
        self.code.extend(instrs.concat());
    }
}
