// x86-64 の命令を、バイト列にする関数を集めたもの。
// どこに置かれるかは知らず、バイト列を返すだけ

/**
 * 計算の途中状態をrax, vmのレジスタの先頭アドレスをrdiに格納する
 * たとえば、vmのr1を読む命令は以下の通りになる
 * 
 * => mov rax, [rdi + 8]
 * 
 * これは以下のバイト列に変換される
 * 
 * => 48 8B 87 08 00 00 00 
 * 
 * 意味は以下の通り
 * 
 * => 48: 64ビットであることを表す. movqのqに相当
 * => 8B: mov命令
 * => 87: raxとrdi
 * => 08 00 00 00 => offset(little endian) 
 * 
 * */ 
// mov rax, [rdi + 8] ; r1を読む

const VALUE_SIZE: u32 = 8; // Value は8バイト
const REX_W: u8 = 0x48;    // 64ビットで計算する

// CPU のレジスタ。右の数は、機械語の中での番号
#[derive(Clone, Copy)]
pub enum Reg {
    Rax = 0, // 計算の途中の置き場
    Rdi = 7, // VM のレジスタの先頭
}

// mov dst, [VM のレジスタ]
pub fn load(dst: Reg, src: u8) -> Vec<u8> {
    [vec![REX_W, 0x8B], vm_register(dst as u8, src)].concat()
}

// add dst, [VM のレジスタ]
pub fn add(dst: Reg, src: u8) -> Vec<u8> {
    [vec![REX_W, 0x03], vm_register(dst as u8, src)].concat()
}

// mov [VM のレジスタ], src
pub fn store(dst: u8, src: Reg) -> Vec<u8> {
    [vec![REX_W, 0x89], vm_register(src as u8, dst)].concat()
}

// mov dst, 64ビットの定数
pub fn mov_u64(dst: Reg, value: u64) -> Vec<u8> {
    [vec![REX_W, 0xB8 + dst as u8], value.to_le_bytes().to_vec()].concat()
}

// mov dst, 32ビットの定数（上半分は自動で0になる）
pub fn mov_u32(dst: Reg, value: u32) -> Vec<u8> {
    [vec![0xB8 + dst as u8], value.to_le_bytes().to_vec()].concat()
}

// ret
pub fn ret() -> Vec<u8> {
    vec![0xC3]
}

// mov eax, pc / ret ： 続きの命令番号を返して、VM に戻る
pub fn exit(pc: usize) -> Vec<u8> {
    [mov_u32(Reg::Rax, pc as u32), ret()].concat()
}

// 「CPU のレジスタ」と「VM のレジスタ」の組を表すバイト列
fn vm_register(reg: u8, register: u8) -> Vec<u8> {
    let offset = register as u32 * VALUE_SIZE;
    let operands = operands(MEMORY, reg, Reg::Rdi);
    [vec![operands], offset.to_le_bytes().to_vec()].concat()
}

// 命令の相手を表す1バイト。上から2ビット、3ビット、3ビットに分かれている
fn operands(mode: u8, reg: u8, rm: Reg) -> u8 {
    mode << 6 | reg << 3 | rm as u8
}

const MEMORY: u8 = 0b10; // rm は [レジスタ + 続く4バイト]
