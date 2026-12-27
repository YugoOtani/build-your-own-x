mod bytecode;
mod jit;
mod programs;
mod value;
mod vm;

use value::Value;
use vm::Vm;

fn main() {
    let one = Value::from_int(1).unwrap();
    let functions = [programs::add()];
    println!("{:?}", Vm::new().run(&functions, &[Value::TRUE, one]));
    println!("{:?}", Vm::new().run_with_jit(&functions, &[Value::TRUE, one]));
}