# web-server
tokio を使わずに、executor・reactor（epoll）・タイマーからなる非同期ランタイムを自作する。最終的に、その上で簡単なWebサーバーを動かし、1スレッドで複数の接続を同時に処理して、Ctrl-C で graceful shutdown させるところまで実装する。async fn を状態機械に変換する部分（Rust特有の部分）はコンパイラに任せ、それを実行するランタイム側を作る。外部依存はlibcのみ。
