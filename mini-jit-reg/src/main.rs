mod bytecode;
mod compiler;
mod jit;
#[cfg(test)]
mod programs;
mod syntax;
mod value;
mod vm;

use vm::Vm;

fn main() {
    let path = std::env::args().nth(1).expect("ファイル名を渡してください");
    let dump = std::env::args().any(|arg| arg == "--dump");
    let source = std::fs::read_to_string(path).expect("ファイルを読めません");
    match compiler::compile(&source) {
        Ok(functions) => run(&functions, dump),
        Err(message) => eprintln!("{message}"),
    }
}

fn run(functions: &[bytecode::Function], dump: bool) {
    if dump {
        functions.iter().for_each(|function| function.dump());
    }
    if let Err(error) = Vm::new().run_with_jit(functions, &[]) {
        eprintln!("実行時エラー: {error:?}");
    }
}