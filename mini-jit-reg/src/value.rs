use std::fmt;

/**
 * 値を表す型
 * 下位ビットが0  => 整数 (実際の値 * 2)
 * 下位ビットが01 => ヒープ上の値 (アドレス + 1)
 * 下位ビットが11 => 定数 (nil, true, false)
 * */ 

pub const NOT_INT_BIT: u8 = 1;

#[repr(transparent)]
#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Value(u64);

impl Value {
    pub const NIL: Value = Value(0b0011);
    pub const FALSE: Value = Value(0b0111);
    pub const TRUE: Value = Value(0b1011);

    // 63ビットに収まらなければ None
    pub fn from_int(n: i64) -> Option<Value> {
        let doubled = n.checked_mul(2)?;
        Some(Value(doubled as u64))
    }

    pub fn from_bool(b: bool) -> Value {
        if b { Value::TRUE } else { Value::FALSE }
    }

    pub fn as_int(self) -> Option<i64> {
        let is_int = self.0 & 1 == 0;
        is_int.then_some(self.0 as i64 >> 1)
    }

    pub fn as_bool(self) -> Option<bool> {
        match self {
            Value::TRUE => Some(true),
            Value::FALSE => Some(false),
            _ => None,
        }
    }
    pub const fn bits(self) -> u64 {
        self.0
    }
}

impl fmt::Debug for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match *self {
            Value::NIL => write!(f, "nil"),
            Value::TRUE => write!(f, "true"),
            Value::FALSE => write!(f, "false"),
            _ => write!(f, "{}", self.as_int().unwrap()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn int_round_trip() {
        for n in [0, 1, -1, 5050, -(1 << 62), (1 << 62) - 1] {
            assert_eq!(Value::from_int(n).unwrap().as_int(), Some(n));
        }
    }

    #[test]
    fn int_out_of_range() {
        assert_eq!(Value::from_int(1 << 62), None);
    }

    #[test]
    fn kinds_do_not_mix() {
        assert_eq!(Value::NIL.as_int(), None);
        assert_eq!(Value::TRUE.as_int(), None);
        assert_eq!(Value::from_int(1).unwrap().as_bool(), None);
    }
}