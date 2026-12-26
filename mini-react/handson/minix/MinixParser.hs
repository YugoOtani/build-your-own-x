-- minix 専用のパーサ：ソースを「そのまま写す JS」と「JSX」の並び（Code）にする
module MinixParser
  ( Piece (..), Node (..), Attr (..), AttrValue (..), Child (..)
  , parseMinix
  ) where

import Control.Applicative
import Control.Monad (unless)
import Data.Char (isAlphaNum, isSpace)
import Data.Maybe (fromMaybe)
import Parser
import MinixAst  

parseMinix :: String -> Either String Code
parseMinix = parse jsCode

-- ===== JS =====

-- JS を読む。"}" の手前か入力の終わりで止まる。隣り合う Raw はまとめる
jsCode :: Parser Code
jsCode = mergeRaw . concat <$> many jsPiece

jsPiece :: Parser Code
jsPiece = choice
  [ raw (stringLit '"')
  , raw (stringLit '\'')
  , template
  , raw lineComment
  , raw blockComment
  , (\n -> [Jsx n]) <$> jsxBlock
  , raw (some (satisfy isIdentChar))    -- 識別子（数値もここで読まれるが問題ない）
  , braceGroup
  , raw ((: []) <$> satisfy (/= '}'))   -- その他の1文字
  ]

raw :: Parser String -> Parser Code
raw p = (\s -> [Raw s]) <$> p

mergeRaw :: Code -> Code
mergeRaw (Raw a : rest) =
  let (raws, rest') = span isRaw rest
  in Raw (concat (a : [s | Raw s <- raws])) : mergeRaw rest'
  where
    isRaw (Raw _) = True
    isRaw _       = False
mergeRaw (p : rest) = p : mergeRaw rest
mergeRaw [] = []

-- "..." / '...'
stringLit :: Char -> Parser String
stringLit q = do
  _ <- char q
  body <- concat <$> many (escaped <|> (: []) <$> satisfy (\c -> c /= q && c /= '\\' && c /= '\n'))
  _ <- char q <?> "文字列が閉じていません"
  pure ([q] ++ body ++ [q])

-- \ と次の1文字をそのまま写す
escaped :: Parser String
escaped = do
  b <- char '\\'
  c <- anySingle
  pure [b, c]

-- `...${ JS }...`
template :: Parser Code
template = do
  _ <- char '`'
  body <- concat <$> many (raw escaped <|> interp <|> raw plain <|> raw (string "$"))
  _ <- char '`' <?> "テンプレートリテラルが閉じていません"
  pure ([Raw "`"] ++ body ++ [Raw "`"])
  where
    interp = do
      _ <- string "${"
      inner <- jsCode
      _ <- char '}'
      pure ([Raw "${"] ++ inner ++ [Raw "}"])
    plain = (: []) <$> satisfy (\c -> c /= '`' && c /= '\\' && c /= '$')

lineComment :: Parser String
lineComment = (++) <$> string "//" <*> many (satisfy (/= '\n'))

blockComment :: Parser String
blockComment = do
  _ <- string "/*"
  body <- manyTill anySingle (string "*/") <?> "コメントが閉じていません"
  pure ("/*" ++ body ++ "*/")

-- { JS }
braceGroup :: Parser Code
braceGroup = do
  _ <- char '{'
  inner <- jsCode
  _ <- char '}'
  pure ([Raw "{"] ++ inner ++ [Raw "}"])

isIdentChar :: Char -> Bool
isIdentChar c = isAlphaNum c || c == '_' || c == '$'

-- ===== JSX =====

-- jsx { <要素> }
jsxBlock :: Parser Node
jsxBlock = do
  _ <- try (string "jsx" <* notFollowedBy (satisfy isIdentChar) <* spaces <* char '{')
  _ <- spaces
  node <- element
  _ <- spaces
  _ <- char '}' <?> "jsx{ の中に要素は1つだけ書けます（最後に } が必要です）"
  pure node

-- <name attr...> 子... </name>  または  <name attr... />
element :: Parser Node
element = do
  _ <- char '<'
  name <- tagName
  attrs <- many (try (some (satisfy isSpace) *> attribute))
  _ <- spaces
  (Element name attrs [] <$ string "/>") <|> do
    _ <- char '>' <?> ("<" ++ name ++ " の後に > が必要です")
    children <- many child
    _ <- string "</" <?> ("</" ++ name ++ "> が必要です")
    close <- tagName
    unless (close == name) $
      failP ("<" ++ name ++ "> の閉じタグが </" ++ close ++ "> になっています")
    _ <- spaces
    _ <- char '>'
    pure (Element name attrs children)

-- name / name="..." / name={ JS }
attribute :: Parser Attr
attribute = do
  name <- some (satisfy (\c -> isAlphaNum c || c `elem` "-_:"))
  value <- optional (char '=' *> (AttrString <$> quoted <|> AttrExpr <$> embedded))
  pure (Attr name (fromMaybe AttrTrue value))

-- "..."（JSX の属性値の文字列はエスケープなし）
quoted :: Parser String
quoted = char '"' *> many (satisfy (/= '"')) <* char '"'

child :: Parser Child
child = choice
  [ ChildExpr <$> embedded
  , ChildElem <$> (notFollowedBy (string "</") *> element)
  , ChildText <$> some (satisfy (`notElem` "<{}"))
  ]

-- { JS }。中の jsx{ も jsCode が読む
embedded :: Parser Code
embedded = char '{' *> jsCode <* (char '}' <?> "} が必要です")

tagName :: Parser String
tagName = some (satisfy (\c -> isAlphaNum c || c `elem` "-_.")) <?> "タグ名が必要です"
