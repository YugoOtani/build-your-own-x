mod bytecode;
mod jit;
mod programs;
mod value;
mod vm;

use value::Value;
use vm::Vm;

fn main() {
    let two = Value::from_int(2).unwrap();
    let three = Value::from_int(3).unwrap();
    println!("{:?}", Vm::new().run_with_jit(&[programs::add()], &[two, three]));
}