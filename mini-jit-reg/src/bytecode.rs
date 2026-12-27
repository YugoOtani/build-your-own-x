use crate::value::Value;

// dst は結果を入れるレジスタ、target はジャンプ先の命令番号
#[derive(Clone, Copy, Debug)]
pub enum Instr {
    LoadInt { dst: u8, value: i32 },
    LoadConst { dst: u8, value: Value },
    Move { dst: u8, src: u8 },
    Add { dst: u8, a: u8, b: u8 },
    Sub { dst: u8, a: u8, b: u8 },
    Mul { dst: u8, a: u8, b: u8 },
    Div { dst: u8, a: u8, b: u8 },
    Mod { dst: u8, a: u8, b: u8 },
    Eq { dst: u8, a: u8, b: u8 },
    Lt { dst: u8, a: u8, b: u8 },
    Le { dst: u8, a: u8, b: u8 },
    Not { dst: u8, src: u8 }, 
    JumpIfFalse { cond: u8, target: u32 },
    Jump { target: u32 },
    Call { dst: u8, function: u16, first_arg: u8 },
    Return { src: u8 },
    Print { src: u8 },
}

pub struct Function {
    pub name: String,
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