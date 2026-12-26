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
