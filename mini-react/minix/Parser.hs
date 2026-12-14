-- 汎用のパーサコンビネータ（minix に依存しない部分）
module Parser
  ( Parser
  , parse
  , failP, try, (<?>)
  , satisfy, char, anySingle, string, spaces, eof, notFollowedBy, manyTill, choice
  ) where

import Control.Applicative
import Data.Char (isSpace)

-- 入力: 残りの文字列・先頭からの位置・行番号
data Input = Input { inp :: String, pos :: Int, lineNo :: Int }

-- 失敗: 失敗した位置（消費の判定に使う）・行番号・メッセージ
data Err = Err { errPos :: Int, errLine :: Int, errMsg :: String }

newtype Parser a = Parser { runParser :: Input -> Either Err (a, Input) }

instance Functor Parser where
  fmap f (Parser p) = Parser $ \i -> case p i of
    Left e        -> Left e
    Right (a, i') -> Right (f a, i')

instance Applicative Parser where
  pure a = Parser $ \i -> Right (a, i)
  pf <*> pa = pf >>= \f -> fmap f pa

instance Monad Parser where
  Parser p >>= f = Parser $ \i -> case p i of
    Left e        -> Left e
    Right (a, i') -> runParser (f a) i'

instance Alternative Parser where
  empty = failP "構文エラー"
  -- p が入力を消費せずに失敗したときだけ q を試す
  Parser p <|> Parser q = Parser $ \i -> case p i of
    Left e | errPos e == pos i -> q i
    r                          -> r

failP :: String -> Parser a
failP msg = Parser $ \i -> Left (Err (pos i) (lineNo i) msg)

-- 失敗しても「消費しなかった」ことにする
try :: Parser a -> Parser a
try (Parser p) = Parser $ \i -> case p i of
  Left e -> Left e { errPos = pos i }
  r      -> r

-- 失敗時のメッセージを差し替える
(<?>) :: Parser a -> String -> Parser a
Parser p <?> msg = Parser $ \i -> case p i of
  Left e -> Left e { errMsg = msg }
  r      -> r

satisfy :: (Char -> Bool) -> Parser Char
satisfy f = Parser $ \(Input s p l) -> case s of
  c : cs | f c -> Right (c, Input cs (p + 1) (if c == '\n' then l + 1 else l))
  c : _        -> Left (Err p l ("unexpected char " ++ show c))
  []           -> Left (Err p l "unexpected end of input")

char :: Char -> Parser Char
char c = satisfy (== c) <?> (show c ++ " is expected")

anySingle :: Parser Char
anySingle = satisfy (const True)

-- 途中まで一致して失敗しても入力を消費しない
string :: String -> Parser String
string s = try (traverse char s)

spaces :: Parser String
spaces = many (satisfy isSpace)

eof :: Parser ()
eof = Parser $ \i -> case inp i of
  []    -> Right ((), i)
  c : _ -> Left (Err (pos i) (lineNo i) ("unexpected char " ++ show c))

-- p が成功しないことを確かめる（入力は消費しない）
notFollowedBy :: Parser a -> Parser ()
notFollowedBy (Parser p) = Parser $ \i -> case p i of
  Left _  -> Right ((), i)
  Right _ -> Left (Err (pos i) (lineNo i) "unexpected input")

manyTill :: Parser a -> Parser end -> Parser [a]
manyTill p end = go
  where go = ([] <$ end) <|> ((:) <$> p <*> go)

choice :: [Parser a] -> Parser a
choice = foldr (<|>) empty

-- | 入力全体を読み切る。失敗したら「何行目: メッセージ」を返す
parse :: Parser a -> String -> Either String a
parse p src = case runParser (p <* eof) (Input src 0 1) of
  Left e       -> Left (show (errLine e) ++ "行目: " ++ errMsg e)
  Right (a, _) -> Right a
