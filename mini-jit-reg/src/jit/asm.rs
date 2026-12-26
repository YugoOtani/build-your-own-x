/**
 * アセンブリを機械語に変換するための構造体
 * 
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

// オペコード（何をする命令か）
const OPCODE_MOV_READ: u8 = 0x8B;  // rax ← メモリ
const OPCODE_MOV_WRITE: u8 = 0x89; // メモリ ← rax
const OPCODE_ADD: u8 = 0x03;       // rax ← rax + メモリ
const OPCODE_SET_RAX: u8 = 0xB8;   // rax ← 続く定数（REX_W があれば8バイト、なければ4バイト）
const OPCODE_SET_RCX: u8 = 0xB9;   // rcx ← 続く定数
const OPCODE_CMP: u8 = 0x3B;       // rax とメモリを比べる
const OPCODE_WITH_BYTE: u8 = 0x83; // 続く1バイトの定数と計算する（計算の種類は CMP_RAX で決まる）
const OPCODE_JUMP: u8 = 0xE9;      // 必ず跳ぶ
const OPCODE_RET: u8 = 0xC3;       // 呼び出し元に戻る

// 2バイトのオペコード。TWO_BYTE_OPCODE のあとに続ける
const TWO_BYTE_OPCODE: u8 = 0x0F;
const OPCODE_JUMP_IF_EQUAL: u8 = 0x84; // 等しかったら跳ぶ
const OPCODE_MOVE_IF_LE: u8 = 0x4E;    // <= だったら、レジスタを写す

// オペコードの前後に付くもの
const REX_W: u8 = 0x48;              // 64ビットで計算する
const RAX_AND_RDI_OFFSET: u8 = 0x87; // 対象は rax と [rdi + 続く4バイト]
const CMP_RAX: u8 = 0xF8;            // rax を比べる（OPCODE_WITH_BYTE に続ける）
const EAX_FROM_ECX: u8 = 0xC1; 

// 機械語を後ろに足していく。
// rdi = VM のレジスタの先頭、rax = 計算の途中の置き場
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

    // mov rax, [VM のレジスタ]
    pub fn emit_load_rax(&mut self, register: u8) {
        self.emit_rax_with_register(OPCODE_MOV_READ, register);
    }

    // add rax, [VM のレジスタ]
    pub fn emit_add_rax(&mut self, register: u8) {
        self.emit_rax_with_register(OPCODE_ADD, register);
    }

    // mov [VM のレジスタ], rax
    pub fn emit_store_rax(&mut self, register: u8) {
        self.emit_rax_with_register(OPCODE_MOV_WRITE, register);
    }

    // mov rax, 64ビットの定数
    pub fn emit_set_rax(&mut self, bits: u64) {
        self.emit_bytes(&[REX_W, OPCODE_SET_RAX]);
        self.emit_bytes(&bits.to_le_bytes());
    }

    // mov eax, pc / ret ： 続きの命令番号を返して、VM に戻る
    pub fn emit_exit(&mut self, pc: usize) {
        self.emit_bytes(&[OPCODE_SET_RAX]);
        self.emit_bytes(&(pc as u32).to_le_bytes());
        self.emit_bytes(&[OPCODE_RET]);
    }

    // rax と、VM のレジスタ1つを使う命令
    fn emit_rax_with_register(&mut self, opcode: u8, register: u8) {
        let offset = register as u32 * VALUE_SIZE;
        self.emit_bytes(&[REX_W, opcode, RAX_AND_RDI_OFFSET]);
        self.emit_bytes(&offset.to_le_bytes());
    }

    fn emit_bytes(&mut self, bytes: &[u8]) {
        self.code.extend_from_slice(bytes);
    }
}