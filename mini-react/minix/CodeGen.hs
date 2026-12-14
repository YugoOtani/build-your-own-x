-- コード生成：Code を JS の文字列にする
module CodeGen (genCode) where

import Data.Char (isSpace)
import Data.List (dropWhileEnd, intercalate)
import Data.Maybe (mapMaybe)
import MinixParser
import MinixAst

genCode :: Code -> String
genCode = concatMap genPiece

genPiece :: Piece -> String
genPiece (Raw s) = s
genPiece (Jsx n) = genNode n

factory :: String
factory = "MiniReact.createElement"

-- MiniReact.createElement(型, props, 子...)
genNode :: Node -> String
genNode (Element name attrs children) =
  factory 
  ++ "(" 
  ++ commaJoin (genType name : genProps attrs : mapMaybe genChild children)
  ++ ")"

-- 小文字で始まるタグは文字列（"div"）、大文字はコンポーネント（変数 Foo）
genType :: String -> String
genType name@(c : _) | c `elem` ['A' .. 'Z'] = name
genType name = jsString name

genProps :: [Attr] -> String
genProps [] = "null"
genProps attrs = "{ " ++ commaJoin (map genAttr attrs) ++ " }"
  where
    genAttr (Attr k v) = jsString k ++ ": " ++ genValue v
    genValue (AttrString s) = jsString s
    genValue (AttrExpr e)   = trim (genCode e)
    genValue AttrTrue       = "true"

-- 空になる子（空白だけのテキスト、空の {}）は Nothing
genChild :: Child -> Maybe String
genChild (ChildElem n) = Just (genNode n)
genChild (ChildExpr e) = let s = trim (genCode e) in if null s then Nothing else Just s
genChild (ChildText t) = jsString <$> cleanText t

-- JSX のテキストの空白規則：
--   改行をまたぐ部分の前後の空白は捨て、空になった行は消し、残った行を空白1つでつなぐ。
--   改行を含まないテキストの空白はそのまま残す
cleanText :: String -> Maybe String
cleanText t =
  let ls = splitLines t
      lastIx = length ls - 1
      trimLine (i, l) =
        (if i == 0 then id else dropWhile isHSpace)
          ((if i == lastIx then id else dropWhileEnd isHSpace) l)
      parts = filter (not . null) (map trimLine (zip [0 :: Int ..] ls))
  in if null parts then Nothing else Just (unwords parts)
  where
    isHSpace c = c == ' ' || c == '\t' || c == '\r'

splitLines :: String -> [String]
splitLines s = case break (== '\n') s of
  (a, [])       -> [a]
  (a, _ : rest) -> a : splitLines rest

-- JS の文字列リテラルにする
jsString :: String -> String
jsString s = "\"" ++ concatMap esc s ++ "\""
  where
    esc '"'  = "\\\""
    esc '\\' = "\\\\"
    esc '\n' = "\\n"
    esc c    = [c]

-- カンマでつなぐ（Python の ", ".join(xs)）
commaJoin :: [String] -> String
commaJoin = intercalate ", "

trim :: String -> String
trim = dropWhileEnd isSpace . dropWhile isSpace
