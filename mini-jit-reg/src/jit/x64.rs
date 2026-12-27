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
    Rcx = 1, // 2つ目の置き場
    Rdi = 7, // VM のレジスタの先頭
}

// mov dst, [VM のレジスタ]
pub fn load(dst: Reg, src: u8) -> Vec<u8> {
    [vec![REX_W, 0x8B], concat_native_reg_and_vm_reg(dst as u8, src)].concat()
}

// add dst, [VM のレジスタ]
pub fn add(dst: Reg, src: u8) -> Vec<u8> {
    [vec![REX_W, 0x03], concat_native_reg_and_vm_reg(dst as u8, src)].concat()
}

// mov [VM のレジスタ], src
pub fn store(dst: u8, src: Reg) -> Vec<u8> {
    [vec![REX_W, 0x89], concat_native_reg_and_vm_reg(src as u8, dst)].concat()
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
pub fn return_to_vm(pc: usize) -> Vec<u8> {
    [mov_u32(Reg::Rax, pc as u32), ret()].concat()
}

// 「CPU のレジスタ」と「VM のレジスタ」の組を表すバイト列
fn concat_native_reg_and_vm_reg(reg: u8, register: u8) -> Vec<u8> {
    let offset = register as u32 * VALUE_SIZE;
    let operands = operands(MODE_REF, reg, Reg::Rdi);
    [vec![operands], offset.to_le_bytes().to_vec()].concat()
}

// 命令の相手を表す1バイト。上から2ビット、3ビット、3ビットに分かれている
fn operands(mode: u8, reg: u8, rm: Reg) -> u8 {
    mode << 6 | reg << 3 | rm as u8
}

const MODE_REF: u8 = 0b10; // レジスタがさす先の値を読む

const MODE_VALUE: u8 = 0b11; // レジスタの値そのものを読む

// ジャンプの距離が入る4バイト。いまは0で、あとで埋める
pub const JMP_PLACEHOLDER: [u8; 4] = [0; 4];

// cmp a, [VM のレジスタ]
pub fn cmp(a: Reg, b: u8) -> Vec<u8> {
    [vec![REX_W, 0x3B], concat_native_reg_and_vm_reg(a as u8, b)].concat()
}

// cmp a, 1バイトの定数
pub fn cmp_u8(a: Reg, value: u8) -> Vec<u8> {
    const CMP: u8 = 7; // 0x83 は足し算などと共用なので、この番号で cmp を選ぶ
    vec![REX_W, 0x83, operands(MODE_VALUE, CMP, a), value]
}

// cmovle dst, src ： 直前の比較が <= だったら、dst に src を写す
pub fn cmovle(dst: Reg, src: Reg) -> Vec<u8> {
    vec![0x0F, 0x4E, operands(MODE_VALUE, dst as u8, src)]
}

// jmp ： 必ず跳ぶ
pub fn jmp() -> Vec<u8> {
    [vec![0xE9], JMP_PLACEHOLDER.to_vec()].concat()
}

// je ： 直前の比較が等しかったら跳ぶ
pub fn je() -> Vec<u8> {
    [vec![0x0F, 0x84], JMP_PLACEHOLDER.to_vec()].concat()
}

// test byte [VM のレジスタ], mask ： mask のビットを見る
pub fn test_bits(register: u8, mask: u8) -> Vec<u8> {
    const TEST: u8 = 0; // 0xF6 はほかの命令と共用なので、この番号で test を選ぶ
    [vec![0xF6], concat_native_reg_and_vm_reg(TEST, register), vec![mask]].concat()
}

// je ： 直前の比較が等しかったら、skip の長さだけ跳ぶ
pub fn je_over(skip: &[u8]) -> Vec<u8> {
    vec![0x74, skip.len() as u8]
}

// jno ： 直前の計算があふれていなければ、skip の長さだけ跳ぶ
pub fn jno_over(skip: &[u8]) -> Vec<u8> {
    vec![0x71, skip.len() as u8]
}