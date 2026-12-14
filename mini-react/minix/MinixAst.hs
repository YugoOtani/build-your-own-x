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