# 付録：JSX変換器 minix

本編では、minixを用意された道具として使いました。ここでは、その中身を作ります。

`jsx{ }` を見つけて、`createElement` の呼び出しに書き換えるだけの、小さなトランスパイラです。Haskellで書いています。

| 節 | 作るファイル | すること |
| --- | --- | --- |
| A-1 | `MinixAst.hs` | 読み取った結果の形を決める |
| A-2 | `Parser.hs` | 文字を順に読む部品 |
| A-3 | `MinixParser.hs` | JSとJSXを読み分ける |
| A-4 | `CodeGen.hs` | `createElement` の呼び出しを書き出す |
| A-5 | `MinixMain.hs`、`Main.hs` | つないで、コマンドにする |

本編とは独立しています。読まなくても、本編は進められます。

## なぜ、文字の置き換えではだめなのか

`<h1>` を `createElement("h1"` に置き換えるだけなら、正規表現でもできそうに見えます。困るのは、これです。

```tsx
jsx{ <button onClick={() => { alert("}"); }}>押す</button> }
```

`onClick={` の終わりは、どの `}` でしょうか。数えていけばよさそうですが、文字列の中にも `}` があります。コメントの中にもありえます。

かといって、JavaScriptの文法を全部読むのは大仕事です。そこで、割り切ります。

1. **JSは、読んだまま写す**。意味は調べません。
2. ただし、**文字列・コメント・テンプレートは、ひとかたまりとして読む**。中のかっこを、数え間違えないためです。
3. `jsx{` を見つけたら、**そこだけ**ちゃんと読む。

`jsx{ }` という印を付けることにしたのも、このためです。ふつうのJSXは、`a < b` の `<` なのか、タグの始まりなのかを、前後の文法から判断しなければなりません。印があれば、迷いません。

## A-1：読み取った結果の形

まず、読み取った結果を、どんな形で持つのかを決めます。ソース全体を、「そのまま写すJS」と「JSX」の並びとして表すことにします。

`web` の隣に `minix` というフォルダを作って、そこに置いていきます（用意したものを使っている場合は、別の名前のフォルダで試してください）。

```haskell
-- MinixAst.hs（新しく作る）
module MinixAst where 

-- ソースは JS の断片と JSX の並び。埋め込み式 { ... } の中も同じ Code になる
type Code = [Piece]

data Piece
  = Raw String          -- JS
  | Jsx Node            -- jsx{ ... }
  deriving Show

data Node = Element String [Attr] [Child]
  deriving Show

data Attr = Attr String AttrValue
  deriving Show

data AttrValue
  = AttrString String   -- name="..."
  | AttrExpr Code       -- name={ JS }
  | AttrTrue            -- name だけ（値なし）
  deriving Show

data Child
  = ChildText String    -- テキスト
  | ChildExpr Code      -- { JS }
  | ChildElem Node      -- 子要素
  deriving Show
```

`AttrExpr` と `ChildExpr` の中身が、また `Code` になっているのが大事なところです。`{items.map((x) => jsx{ <li>{x}</li> })}` のように、**JSの中にJSX、その中にまたJS**と、何段でも入れ子にできます。

## A-2：文字を順に読む部品

次に、文字を順に読んでいく道具を作ります。こういう道具を、パーサと呼びます。

### パーサの型

パーサは、「残りの入力を受け取って、読めた値と、その残りを返す関数」です。まず、受け取る入力と、失敗したときに返すものの型を決めます。

```haskell
-- Parser.hs（新しく作る）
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
```

`Input` は、残りの文字列に、位置と行番号を付けたものです。行番号はエラーの表示に、位置は「どこまで読み進めたか」を調べるのに使います。

これを使うと、パーサの型はこう書けます。

```haskell
-- Parser.hs の続き
newtype Parser a = Parser { runParser :: Input -> Either Err (a, Input) }
```

`Parser a` の中身は、`Input -> Either Err (a, Input)` という関数です。

1. **`a`**：読めた値の型です。1文字読むパーサなら `Parser Char`、タグを1つ読むパーサなら `Parser Node` になります。
2. **`Right (a, Input)`**：成功です。読めた値と、読み終わったあとの残りを返します。
3. **`Left Err`**：失敗です。

`newtype` で包んでいるのは、ただの関数のままだと、このあとの `instance` を付けられないからです。中の関数を取り出すときは、`runParser` を使います。

ここからは、小さなパーサをつないで、大きなパーサを作れるようにします。つなぎ方は4つの型クラスで決まっているので、順に実装していきます。

### `Functor`：読めた値を変える

`fmap` の型は、`Parser` に当てはめるとこうなります。

```haskell
-- イメージ
fmap :: (a -> b) -> Parser a -> Parser b
```

`a` を読むパーサと、`a` を `b` に変える関数から、`b` を読むパーサを作ります。

```haskell
-- Parser.hs の続き
instance Functor Parser where
  fmap f (Parser p) = Parser $ \i -> case p i of
    Left e        -> Left e
    Right (a, i') -> Right (f a, i')
```

`p` を動かして、成功したら値にだけ `f` を使います。残りの入力 `i'` は、そのまま次へ渡します。失敗したときは `a` がないので、エラーをそのまま返します。

### `Applicative`：2つを続けて読む

次は、パーサを2つ続けて動かすつなぎ方です。

```haskell
-- イメージ
pure  :: a -> Parser a
(<*>) :: Parser (a -> b) -> Parser a -> Parser b
```

`pure` は、何も読まずに、渡された値を返すパーサです。`<*>` は、関数を読むパーサと、その引数を読むパーサを、この順に動かして、結果を関数に当てはめます。

```haskell
-- Parser.hs の続き
instance Applicative Parser where
  pure a = Parser $ \i -> Right (a, i)
  pf <*> pa = pf >>= \f -> fmap f pa
```

「関数を読む」というのは変に聞こえますが、`(:) <$> p <*> q` のように使うと意味が見えてきます。`(:) <$> p` は、`p` で1つ読んで、「残りのリストを渡せば、先頭に付ける関数」を返すパーサです。`<*> q` で、その残りのリストを読みます。

結果を片方だけ使いたいときは、`p <* q`（`p` の値を残す）と `p *> q`（`q` の値を残す）が使えます。どちらも `<*>` から自動で決まるので、書く必要はありません。

### `Monad`：読めた値を見て、次に読むものを決める

`<*>` では、2つ目のパーサは最初から決まっていました。`>>=` は、1つ目で**読めた値を見てから**、次のパーサを決められます。

```haskell
-- イメージ
(>>=) :: Parser a -> (a -> Parser b) -> Parser b
```

2つ目の引数が、パーサそのものではなく、`a -> Parser b` という関数になっているのが違いです。

```haskell
-- Parser.hs の続き
instance Monad Parser where
  Parser p >>= f = Parser $ \i -> case p i of
    Left e        -> Left e
    Right (a, i') -> runParser (f a) i'
```

`p` が成功したら、読めた値 `a` を `f` に渡します。すると次のパーサ `f a :: Parser b` が手に入るので、残りの入力 `i'` で動かします。

これが要るのは、タグの名前のように、前に読んだものによって続きが変わるところです。`<div>` を読んだら、最後は `</div>` でなければなりません。`do` で書いた処理は、この `>>=` に置き換わります。

### `Alternative`：だめなら、別のほうを試す

最後は、2つのパーサのどちらかで読むつなぎ方です。

```haskell
-- イメージ
empty :: Parser a
(<|>) :: Parser a -> Parser a -> Parser a
```

同じ `a` を読むパーサを2つ受け取って、1つにします。`empty` は、必ず失敗するパーサです。

```haskell
-- Parser.hs の続き
instance Alternative Parser where
  empty = failP "構文エラー"
  -- p が入力を消費せずに失敗したときだけ q を試す
  Parser p <|> Parser q = Parser $ \i -> case p i of
    Left e | errPos e == pos i -> q i
    r                          -> r

failP :: String -> Parser a
failP msg = Parser $ \i -> Left (Err (pos i) (lineNo i) msg)
```

`<|>` には、条件が付いています。`errPos e == pos i`、つまり失敗した位置が始めの位置と同じとき、言い換えると**1文字も読み進めずに失敗したときだけ**、`q` を試します。

`<div` まで読んでから失敗したら、それは書き間違いです。黙って別の読み方を試すより、その場でエラーを出したほうが親切です。

`Alternative` を実装すると、くり返しの `many`（0回以上）、`some`（1回以上）、`optional`（あってもなくてもよい）も使えるようになります。どれも `<|>` と `<*>` から作られているからです。

### 失敗のしかたを変える

途中まで読んで失敗しても、`<|>` で別のほうを試したいことがあります。そのときに使うのが `try` です。

```haskell
-- Parser.hs の続き
-- 失敗しても「消費しなかった」ことにする
try :: Parser a -> Parser a
try (Parser p) = Parser $ \i -> case p i of
  Left e -> Left e { errPos = pos i }
  r      -> r
```

型は `Parser a -> Parser a` なので、読める値は変わりません。変わるのは失敗したときだけで、`errPos` を始めの位置に書き換えます。すると `<|>` からは「1文字も読み進めなかった」ように見えるので、次を試してもらえます。

もう1つ、エラーの文を差し替える `<?>` も作ります。

```haskell
-- Parser.hs の続き
-- 失敗時のメッセージを差し替える
(<?>) :: Parser a -> String -> Parser a
Parser p <?> msg = Parser $ \i -> case p i of
  Left e -> Left e { errMsg = msg }
  r      -> r
```

`char '>' <?> "> が必要です"` のように、パーサの後ろに書いて使います。

### 1文字を読む

つなぎ方がそろったので、つなぐ元になるパーサを作ります。いちばん小さいのが、条件に合う1文字を読む `satisfy` です。

```haskell
-- Parser.hs の続き
satisfy :: (Char -> Bool) -> Parser Char
satisfy f = Parser $ \(Input s p l) -> case s of
  c : cs | f c -> Right (c, Input cs (p + 1) (if c == '\n' then l + 1 else l))
  c : _        -> Left (Err p l ("unexpected char " ++ show c))
  []           -> Left (Err p l "unexpected end of input")
```

条件 `f` に合えば、その文字 `c` を返し、残りの入力を1文字分進めます。改行を読んだときは、行番号も進めます。文字を実際に読み進めるのは、この `satisfy` だけです。ほかのパーサは、全部これを組み合わせて作ります。

```haskell
-- Parser.hs の続き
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
```

1. **`char`**：決まった1文字を読みます。
2. **`anySingle`**：どんな文字でも、1文字読みます。
3. **`string`**：決まった文字列を読みます。`traverse char s :: Parser String` は、`s` の文字を前から順に `char` で読んで、結果を1つの文字列にまとめます。`try` を付けているので、`js` まで合って `x` で失敗しても、読み進めなかったことになります。
4. **`spaces`**：空白を、あるだけ読みます。0個でも成功します。
5. **`eof`**：入力が終わっていることを確かめます。読める値がないので、型は `Parser ()` です。

### 組み合わせて使う道具

あとは、minixで何度も使う形を、関数にしておきます。

```haskell
-- Parser.hs の続き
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
```

1. **`notFollowedBy p`**：`p` で読めるものが、次に**来ない**ことを確かめます。`p` が失敗したら成功です。返すのは元の入力 `i` なので、読み進めません。
2. **`manyTill p end`**：`end` が読めるまで、`p` をくり返します。型にあるとおり、`end` で読めた値は使わず、`p` で読めた `a` だけを集めて `[a]` にします。
3. **`choice`**：パーサのリストを、前から順に試します。`<|>` を並べて書くのと同じです。

最後に、外から呼ぶ `parse` です。

```haskell
-- Parser.hs の続き
-- | 入力全体を読み切る。失敗したら「何行目: メッセージ」を返す
parse :: Parser a -> String -> Either String a
parse p src = case runParser (p <* eof) (Input src 0 1) of
  Left e       -> Left (show (errLine e) ++ "行目: " ++ errMsg e)
  Right (a, _) -> Right a
```

`Parser a` を、ふつうの関数 `String -> Either String a` に変えるのが役目です。`p <* eof` にしているので、最後まで読み切れなければ失敗になります。

### 動かしてみる

それでは、`ghci` で試してみましょう。

```sh
ghci Parser.hs
```

`jsx` の後ろに `{` が来るときと、来ないときです。

```txt
ghci> parse (string "jsx" *> spaces *> char '{') "jsx  {"
Right '{'
ghci> parse (string "jsx" *> spaces *> char '{') "jsx  <"
Left "1\34892\30446: '{' is expected"
```

`\34892\30446` は、「行目」という文字です。

## A-3：JSとJSXを読み分ける

この道具を使って、ソースをJSとJSXに読み分けます。最初に決めた割り切りを、そのままコードにします。

### JSを読む

外から呼ぶのは `parseMinix` です。ソース全体を、JSとして読み始めます。

```haskell
-- MinixParser.hs（新しく作る）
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
```

JSを読む `jsCode` は、「ひとかたまり」を読む `jsPiece` を、読めるだけくり返します。

```haskell
-- MinixParser.hs の続き
-- ===== JS =====

-- JS を読む。"}" の手前か入力の終わりで止まる。隣り合う Raw はまとめる
jsCode :: Parser Code
jsCode = mergeRaw . concat <$> many jsPiece
```

型を追うと、`many jsPiece` は `Parser [Code]` です。`Code` は `[Piece]` なので、`concat` で1段つぶして `Code` に戻し、`mergeRaw` で整えます。

`jsPiece` は、かたまりの種類を、上から順に試します。

```haskell
-- MinixParser.hs の続き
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
```

1. **文字列、テンプレート、コメント**：中のかっこを数え間違えないように、最初に見ます。
2. **`jsxBlock`**：`jsx{ … }` です。読めた `Node` を `Jsx` で包みます。
3. **識別子**：1文字ずつではなく、まとめて読みます。`myjsx{` の途中の `jsx{` を、始まりと間違えないためです。
4. **`braceGroup`**：`{ … }` を、ひとかたまりで読みます。
5. **その他の1文字**：`}` だけは読みません。`{ }` の中を読んでいるときに、そこで止まるためです。

`choice` に並べるパーサは、型が全部同じ `Parser Code` でなければなりません。文字列を読むパーサは `Parser String` なので、`raw` でそろえています。

```haskell
-- MinixParser.hs の続き
raw :: Parser String -> Parser Code
raw p = (\s -> [Raw s]) <$> p
```

その他の文字は1文字ずつ読むので、そのままだと `[Raw "=", Raw " ", Raw "("]` のように細かく分かれます。`mergeRaw` で、隣り合う `Raw` を1つにつなぎます。

```haskell
-- MinixParser.hs の続き
mergeRaw :: Code -> Code
mergeRaw (Raw a : rest) =
  let (raws, rest') = span isRaw rest
  in Raw (concat (a : [s | Raw s <- raws])) : mergeRaw rest'
  where
    isRaw (Raw _) = True
    isRaw _       = False
mergeRaw (p : rest) = p : mergeRaw rest
mergeRaw [] = []
```

`span isRaw` で、先頭から続く `Raw` を取り出してつなぎ、`Jsx` が来たら、その先でまた同じことを行います。

### ひとかたまりを読む

ここからは、`jsPiece` に並べたパーサを作ります。まず、文字列です。引用符 `q` を引数にして、`"` と `'` の両方で使えるようにします。

```haskell
-- MinixParser.hs の続き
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
```

中身は、「`\` と次の1文字」か、「引用符でも `\` でも改行でもない1文字」のくり返しです。`escaped` を先に試すので、`"a\"b"` の途中の `"` を、終わりと間違えません。どちらも `Parser String` にそろえてあるので、`many` の結果は `[String]` になり、`concat` でつながります。

次は、テンプレートです。ほかの文字列と違って、`${ }` の中にJSが書けます。

```haskell
-- MinixParser.hs の続き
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
```

`interp` で、中身をもう一度 `jsCode` で読んでいます。`${ }` の中に `jsx{ }` を書いても変換されるのは、このためです。中に `Jsx` が入るかもしれないので、型は `Parser String` ではなく `Parser Code` です。

コメントは、終わりまでをそのまま写します。

```haskell
-- MinixParser.hs の続き
lineComment :: Parser String
lineComment = (++) <$> string "//" <*> many (satisfy (/= '\n'))

blockComment :: Parser String
blockComment = do
  _ <- string "/*"
  body <- manyTill anySingle (string "*/") <?> "コメントが閉じていません"
  pure ("/*" ++ body ++ "*/")
```

最後に、`{ }` です。

```haskell
-- MinixParser.hs の続き
-- { JS }
braceGroup :: Parser Code
braceGroup = do
  _ <- char '{'
  inner <- jsCode
  _ <- char '}'
  pure ([Raw "{"] ++ inner ++ [Raw "}"])

isIdentChar :: Char -> Bool
isIdentChar c = isAlphaNum c || c == '_' || c == '$'
```

`braceGroup` の中身も `jsCode` です。`jsCode` は `}` の手前で止まるので、内側の `{ }` を読み終えてから、外側の `}` に戻ってきます。これで、`{() => { … }}` の終わりを間違えません。

### JSXを読む

JSXは形が決まっているので、ちゃんと読みます。まず、始まりの `jsx{` と、終わりの `}` です。

```haskell
-- MinixParser.hs の続き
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
```

`notFollowedBy (satisfy isIdentChar)` は、`jsx` のすぐ後ろに文字が続かないことを確かめています。`jsxFoo{` を、始まりと間違えないためです。始まりの全体に `try` を付けているので、`jsx` まで読んで `{` がなくても、ふつうの識別子として読み直せます。

次が、タグ1つ分です。

```haskell
-- MinixParser.hs の続き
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
```

1. **開きタグ**：名前を読み、空白に続く属性をあるだけ読みます。
2. **`/>` で終わるとき**：子はないので、`Element name attrs []` を返します。`x <$ p` は、`p` が成功したら、読めた値の代わりに `x` を返す書き方です。
3. **`>` で終わるとき**：子を読めるだけ読み、閉じタグの名前を確かめます。

`unless (close == name)` で、開いたタグと閉じたタグの名前を比べています。先に読んだ `name` を、あとで使っています。A-2の `>>=` があるから書ける形です。

属性は、値の書き方が3通りあります。

```haskell
-- MinixParser.hs の続き
-- name / name="..." / name={ JS }
attribute :: Parser Attr
attribute = do
  name <- some (satisfy (\c -> isAlphaNum c || c `elem` "-_:"))
  value <- optional (char '=' *> (AttrString <$> quoted <|> AttrExpr <$> embedded))
  pure (Attr name (fromMaybe AttrTrue value))
```

`optional` の型は `Parser a -> Parser (Maybe a)` です。`=` がなければ `Nothing` が返るので、`fromMaybe AttrTrue` で「名前だけの属性」にします。`=` があれば、`"…"` は `AttrString`、`{…}` は `AttrExpr` で包みます。どちらも `AttrValue` になるので、`<|>` でつなげます。

```haskell
-- MinixParser.hs の続き
-- "..."（JSX の属性値の文字列はエスケープなし）
quoted :: Parser String
quoted = char '"' *> many (satisfy (/= '"')) <* char '"'
```

子は、`{ JS }`、別のタグ、文字の3通りです。

```haskell
-- MinixParser.hs の続き
child :: Parser Child
child = choice
  [ ChildExpr <$> embedded
  , ChildElem <$> (notFollowedBy (string "</") *> element)
  , ChildText <$> some (satisfy (`notElem` "<{}"))
  ]
```

別のタグを読む前に、`</` ではないことを確かめています。`</` なら、それは子ではなく、自分の閉じタグだからです。

残りは、`{ JS }` とタグの名前です。

```haskell
-- MinixParser.hs の続き
-- { JS }。中の jsx{ も jsCode が読む
embedded :: Parser Code
embedded = char '{' *> jsCode <* (char '}' <?> "} が必要です")

tagName :: Parser String
tagName = some (satisfy (\c -> isAlphaNum c || c `elem` "-_.")) <?> "タグ名が必要です"
```

`embedded` も、中身は `jsCode` です。JSを読む `jsCode` が `jsxBlock` を呼び、JSXを読む `embedded` が `jsCode` を呼びます。お互いに呼び合うので、JSとJSXが何段入れ子になっても読めます。

## A-4：`createElement` を書き出す

読み取れるようになったので、今度は書き出します。JSはそのまま、JSXは `createElement` の呼び出しにして、JSの文字列に戻します。

読み取りの型は失敗することがありましたが、書き出しは `Code -> String` という、ふつうの関数です。正しく読めたものだけが、ここに来るからです。

```haskell
-- CodeGen.hs（新しく作る）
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
```

`Raw` は写すだけで、`Jsx` のときだけ `genNode` で変換します。

```haskell
-- CodeGen.hs の続き
factory :: String
factory = "MiniReact.createElement"

-- MiniReact.createElement(型, props, 子...)
genNode :: Node -> String
genNode (Element name attrs children) =
  factory 
  ++ "(" 
  ++ commaJoin (genType name : genProps attrs : mapMaybe genChild children)
  ++ ")"
```

`createElement` の引数の順に、型、`props`、子を並べて、カンマでつなぎます。子だけ `mapMaybe` を使っているのは、空白だけの文字のように、書き出さない子があるからです。`genChild` が `Nothing` を返した子は、取り除かれます。

型の書き出し方は、名前の1文字目で決まります。

```haskell
-- CodeGen.hs の続き
-- 小文字で始まるタグは文字列（"div"）、大文字はコンポーネント（変数 Foo）
genType :: String -> String
genType name@(c : _) | c `elem` ['A' .. 'Z'] = name
genType name = jsString name
```

小文字なら `"div"` という文字列、大文字なら `Count` という変数の名前です。ステップ9で、minixを変えなくて済んだのは、この関数のおかげです。

次は、属性です。

```haskell
-- CodeGen.hs の続き
genProps :: [Attr] -> String
genProps [] = "null"
genProps attrs = "{ " ++ commaJoin (map genAttr attrs) ++ " }"
  where
    genAttr (Attr k v) = jsString k ++ ": " ++ genValue v
    genValue (AttrString s) = jsString s
    genValue (AttrExpr e)   = trim (genCode e)
    genValue AttrTrue       = "true"
```

`AttrValue` の3通りに合わせて、書き出し方を分けています。`AttrExpr` の中身は `Code` なので、もう一度 `genCode` に渡します。属性の中の `jsx{ }` も、ここで変換されます。

子も同じように、3通りに分けます。

```haskell
-- CodeGen.hs の続き
-- 空になる子（空白だけのテキスト、空の {}）は Nothing
genChild :: Child -> Maybe String
genChild (ChildElem n) = Just (genNode n)
genChild (ChildExpr e) = let s = trim (genCode e) in if null s then Nothing else Just s
genChild (ChildText t) = jsString <$> cleanText t
```

難しいのは、文字の空白です。読みやすいように改行して書いた分まで、文字として出てしまうと困ります。そこで、`cleanText` でJSXの決まりどおりに整えます。

```haskell
-- CodeGen.hs の続き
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
```

行に分けて、改行のある側の空白だけを捨てます。最初の行の前と、最後の行の後ろには改行がないので、残します。

```txt
"count: "                  → "count: "       改行がないので、空白も残る
"\n    こんにちは\n  "      → "こんにちは"      改行の前後の空白は捨てる
"\n    "                   → 出さない          空白だけなら、子にしない
```

最後に、小さな道具が3つです。

```haskell
-- CodeGen.hs の続き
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
```

`jsString` は、`"` や改行を `\"` や `\n` に変えます。そのまま書き出すと、できたJSの文字列が途中で終わってしまうからです。

## A-5：つないで、コマンドにする

最後に、ここまでの部品をつないで、ファイルを変換するコマンドにします。まず、読み取りと書き出しをつなぎます。

```haskell
-- MinixMain.hs（新しく作る）
-- minix の変換 = 構文解析 → コード生成
module MinixMain (transform) where

import CodeGen (genCode)
import MinixParser (parseMinix)

transform :: String -> Either String String
transform src = genCode <$> parseMinix src
```

`Main.hs` では、渡されたソースを変換して、結果を出します。失敗したら、エラーを出して終わります。

```haskell
-- Main.hs（新しく作る）
module Main (main) where

import MinixMain (transform)
import System.Exit (exitFailure)
import System.IO

main :: IO ()
main = do
  mapM_ (`hSetEncoding` utf8) [stdin, stdout, stderr]
  src <- getContents
  case transform src of
    Right out -> putStr out
    Left err  -> hPutStrLn stderr err >> exitFailure
```

### 動かしてみる

それでは、ビルドして動かしてみましょう。

```sh
ghc -O -outputdir build Main.hs -o minix
echo 'const e = jsx{ <Count start={1}>hi</Count> };' | ./minix
```

結果は、こうなりました。

```txt
const e = MiniReact.createElement(Count, { "start": 1 }, "hi");
```

変換できました！　書き間違えたときも、試してみましょう。

```sh
echo 'const e = jsx{ <p>hi</div> };' | ./minix
```

どの行の何が違うのかが、出てきます。

```txt
1行目: <p> の閉じタグが </div> になっています
```

`gen.sh` は、これを `ui/` の全部の `.mx` に対して実行しているだけです。

## 対応していないこと

小さく保つために、次のものは入れていません。

1. `<>…</>`（フラグメント）
2. `{...props}`（まとめて渡す書き方）
3. `&nbsp;` のような文字参照
4. `/[}]/` のような正規表現。中のかっこを、数え間違えることがあります。

::: info 補足：本物のJSXは、だれが変換しているの？
ふだんReactで書いているJSXも、minixのような変換を通っています。行っているのはReactではなく、Babel、TypeScript、esbuildなどです。最近は、`createElement` の代わりに `react/jsx-runtime` の `jsx` という関数を呼ぶ形に変換しますが、受け取るものはほとんど同じです。
:::
