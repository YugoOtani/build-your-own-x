// dst は結果を入れるレジスタ、target はジャンプ先の命令番号
#[derive(Clone, Copy, Debug)]
pub enum Instr {
    LoadInt { dst: u8, value: i32 },
    Add { dst: u8, a: u8, b: u8 },
    Le { dst: u8, a: u8, b: u8 }, // a <= b
    JumpIfFalse { cond: u8, target: u32 },
    Jump { target: u32 },
    Call { dst: u8, function: u16, first_arg: u8 },
    Return { src: u8 },
}

pub struct Function {
    pub name: &'static str,
    pub code: Vec<Instr>,
}

impl Function {
    pub fn dump(&self) {
        println!("fn {}", self.name);
        for (pc, instr) in self.code.iter().enumerate() {
            println!("{pc:>3}: {instr:?}");
        }
    }
}