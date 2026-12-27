use crate::bytecode::{Function, Instr::*};

// r0 = n, r1 = s, r2 = i, r3 = 定数1, r4 = 比較の結果
#[allow(dead_code)]
pub fn sum() -> Function {
    let code = vec![
        LoadInt { dst: 1, value: 0 },
        LoadInt { dst: 2, value: 1 },
        LoadInt { dst: 3, value: 1 },
        Le { dst: 4, a: 2, b: 0 },           // 3: ループの先頭
        JumpIfFalse { cond: 4, target: 8 },
        Add { dst: 1, a: 1, b: 2 },
        Add { dst: 2, a: 2, b: 3 },
        Jump { target: 3 },
        Return { src: 1 },                   // 8: ループを抜けた先
    ];
    Function { name: "sum".to_string(), code }
}

// r0 = a, r1 = b
#[allow(dead_code)]
pub fn add() -> Function {
    let code = vec![
        Add { dst: 0, a: 0, b: 1 },
        Return { src: 0 },
    ];
    Function { name: "add".to_string(), code }
}

#[allow(dead_code)]
pub fn fib() -> Function {
    let code = vec![
        LoadInt { dst: 1, value: 1 },
        Le { dst: 2, a: 0, b: 1 },
        JumpIfFalse { cond: 2, target: 4 },
        Return { src: 0 },
        LoadInt { dst: 1, value: -1 },              // 4: n > 1 のとき
        Add { dst: 3, a: 0, b: 1 },
        Call { dst: 3, function: 0, first_arg: 3 },
        Add { dst: 4, a: 0, b: 1 },
        Add { dst: 4, a: 4, b: 1 },
        Call { dst: 4, function: 0, first_arg: 4 },
        Add { dst: 3, a: 3, b: 4 },
        Return { src: 3 },
    ];
    Function { name: "fib".to_string(), code }
}

#[allow(dead_code)]
pub fn forever() -> Function {
    let code = vec![
        LoadInt { dst: 0, value: 0 },
        Call { dst: 1, function: 0, first_arg: 1 },
        Return { src: 1 },
    ];
    Function { name: "forever".to_string(), code }
}