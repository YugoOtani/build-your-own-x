mod bytecode;
mod programs;
mod value;
mod vm;

use value::Value;
use vm::Vm;

fn main() {
    println!("{:?}", Vm::new().run(&[programs::forever()], &[]));
}