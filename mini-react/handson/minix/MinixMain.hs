-- minix の変換 = 構文解析 → コード生成
module MinixMain (transform) where

import CodeGen (genCode)
import MinixParser (parseMinix)

transform :: String -> Either String String
transform src = genCode <$> parseMinix src
