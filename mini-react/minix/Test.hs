module Main (main) where

import Control.Monad (unless)
import Data.Char (isSpace)
import Data.List (dropWhileEnd, intercalate, isPrefixOf, stripPrefix)
import MinixMain (transform)
import System.Environment (getArgs)
import System.Exit (exitFailure)
import System.IO

data Expect = Same | Output String | Error (Maybe String)

data Case = Case { caseName :: String, caseInput :: String, caseExpect :: Expect }

main :: IO ()
main = do
  hSetEncoding stdout utf8
  args <- getArgs
  let file = case args of
        [f] -> f
        _   -> "cases.txt"
  h <- openFile file ReadMode
  hSetEncoding h utf8
  cases <- parseCases <$> hGetContents h
  results <- mapM runCase cases
  putStrLn (show (length (filter id results)) ++ "/" ++ show (length results) ++ " OK")
  unless (and results) exitFailure

-- 1ケースを実行して結果を表示する
runCase :: Case -> IO Bool
runCase c = case (caseExpect c, transform (caseInput c)) of
  (Same, Right out) | out == caseInput c         -> pass
  (Output want, Right out) | out == want         -> pass
  (Error Nothing, Left _)                        -> pass
  (Error (Just want), Left err) | err == want    -> pass
  (_, Right out) -> failWith ("出力: " ++ out)
  (_, Left err)  -> failWith ("エラー: " ++ err)
  where
    pass = report True ""
    failWith = report False
    report ok detail = do
      putStrLn ((if ok then "OK " else "NG ") ++ caseName c
                ++ (if null detail then "" else "\n   " ++ detail))
      pure ok

-- cases.txt を読む
parseCases :: String -> [Case]
parseCases = go . lines
  where
    go [] = []
    go (l : ls)
      | Just name <- stripPrefix "=== " l =
          let (inputLines, rest1) = break ("--- " `isPrefixOf`) ls
          in case rest1 of
               sep : rest2 ->
                 let (body, rest3) = break ("=== " `isPrefixOf`) rest2
                     body' = filter (not . ("# " `isPrefixOf`)) body   -- "# " で始まる行はメモ
                 in Case name (intercalate "\n" inputLines) (toExpect (drop 4 sep) body') : go rest3
               [] -> error ("（--- ...）がありません: " ++ name)
      | otherwise = go ls

    toExpect kind body = case kind of
      "same"   -> Same
      "output" -> Output (dropWhileEnd (== '\n') (intercalate "\n" body))
      "error"  -> Error (let msg = trim (intercalate "\n" body)
                         in if null msg then Nothing else Just msg)
      _        -> error ("unexpected expectation: " ++ kind)

    trim = dropWhileEnd isSpace . dropWhile isSpace
