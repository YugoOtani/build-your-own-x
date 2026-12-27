use crate::value::Value;
use TokenKind::*;

#[derive(Clone, Debug, PartialEq)]
pub enum TokenKind {
    Int(Value),
    Name(String),          // 変数や関数の名前
    Keyword(&'static str), // KEYWORDS のどれか
    Symbol(&'static str),  // SYMBOLS のどれか
    Newline,
    End, // ファイルの終わり
}

pub struct Token {
    pub kind: TokenKind,
    pub line: usize, // エラーを知らせるための行番号
}

const COMMENT: &str = "--";

const KEYWORDS: [&str; 15] = [
    "fn", "let", "if", "then", "else", "while", "do", "return", "end", "and", "or", "not",
    "true", "false", "nil",
];

// 長いものから先に書く
const SYMBOLS: [&str; 15] = [
    "<=", ">=", "==", "!=", "+", "-", "*", "/", "%", "(", ")", ",", "<", ">", "=",
];

pub fn tokenize(source: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    for (index, text) in source.lines().enumerate() {
        let line = index + 1;
        let kinds = tokenize_line(text).map_err(|message| format!("{line}行目: {message}"))?;
        tokens.extend(kinds.into_iter().map(|kind| Token { kind, line }));
    }
    let last_line = source.lines().count();
    tokens.push(Token { kind: End, line: last_line });
    Ok(tokens)
}

// 1行分。何か書いてある行だけ、最後に Newline を付ける
fn tokenize_line(text: &str) -> Result<Vec<TokenKind>, String> {
    let mut kinds = Vec::new();
    let code = text.split(COMMENT).next().unwrap();
    let mut rest = code.trim_start();
    while !rest.is_empty() {
        let (kind, len) = read_token(rest)?;
        kinds.push(kind);
        rest = rest[len..].trim_start();
    }
    if !kinds.is_empty() {
        kinds.push(Newline);
    }
    Ok(kinds)
}

// 先頭のトークンと、その長さ
fn read_token(rest: &str) -> Result<(TokenKind, usize), String> {
    let first = rest.chars().next().unwrap();
    if first.is_ascii_digit() {
        read_int(rest)
    } else if is_name_char(first) {
        Ok(read_word(rest))
    } else {
        read_symbol(rest)
    }
}

fn read_int(rest: &str) -> Result<(TokenKind, usize), String> {
    let digits = take_while(rest, |c| c.is_ascii_digit());
    let value = digits.parse().ok().and_then(Value::from_int);
    let value = value.ok_or(format!("{digits} は大きすぎます"))?;
    Ok((Int(value), digits.len()))
}

fn read_word(rest: &str) -> (TokenKind, usize) {
    let word = take_while(rest, is_name_char);
    let keyword = KEYWORDS.into_iter().find(|keyword| *keyword == word);
    let kind = keyword.map_or(Name(word.to_string()), Keyword);
    (kind, word.len())
}

fn read_symbol(rest: &str) -> Result<(TokenKind, usize), String> {
    let symbol = SYMBOLS.into_iter().find(|symbol| rest.starts_with(symbol));
    let symbol = symbol.ok_or(format!("{rest} の先頭の文字は使えません"))?;
    Ok((Symbol(symbol), symbol.len()))
}

fn is_name_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

// 条件に合う文字が続くところまで
fn take_while(text: &str, matches: impl Fn(char) -> bool) -> &str {
    let end = text.find(|c| !matches(c)).unwrap_or(text.len());
    &text[..end]
}

impl std::fmt::Display for TokenKind {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Int(value) => write!(f, "{value:?}"),
            Name(name) => write!(f, "{name}"),
            Keyword(text) | Symbol(text) => write!(f, "{text}"),
            Newline => write!(f, "改行"),
            End => write!(f, "ファイルの終わり"),
        }
    }
}