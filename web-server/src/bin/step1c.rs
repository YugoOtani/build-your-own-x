// ステップ1c(optional)：入れ子にすると、wake の後は一番上から poll し直される
/*  TL;DR 
- 1bで非同期関数がFutureオブジェクト(状態機械+ローカル変数)に変換されることがわかった
- async/awaitが入れ子になった場合は親が子のFutureオブジェクト(状態機械+ローカル変数)を再帰的に持つ
- 葉(一番下の子)がpollでPendingを返すと、葉が親から渡されてきたContext(一番上の親のWaker)を登録した後、
Pendingを一番上の親まで運ぶ(普通のreturn)
- したがってWakerが起こすのは一番上位の親のFutureオブジェクト(をもつexecutor)となる => 起こされたところから子に辿っていくことで
await時のコールスタックの状態を再現している(stackless方式)
- ちなみにstackful方式ではコールスタックを丸ごと持っている(goroutineなど). 限定継続でスタックを持っておくのと同じような感じ
*/ 
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::thread::{self, Thread};
use std::time::{Duration, Instant};

// ---------- 入れ子：Hello を2回待つ Outer（outer() を手で書いたもの） ----------
//
// async fn outer() -> u32 {
//     let a = hello().await;   // 停止地点1
//     let b = hello().await;   // 停止地点2（a は .await をまたぐ）
//     a + b
// }

enum Outer {
    Start,
    WaitFirst(Hello),                    // 子の状態機械を丸ごと持つ
    WaitSecond { a: u32, hello: Hello }, // a も一緒に持つ
    Done,
}

impl Future for Outer {
    type Output = u32;

    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<u32> {
        println!("  [poll] Outer");
        let this = &mut *self;
        loop {
            match this {
                Outer::Start => *this = Outer::WaitFirst(Hello::Start),
                // 子の Hello を、受け取った cx のまま poll する
                Outer::WaitFirst(hello) => match Pin::new(hello).poll(cx) {
                    Poll::Pending => return Poll::Pending, // 子が Pending なら自分も Pending
                    Poll::Ready(a) => *this = Outer::WaitSecond { a, hello: Hello::Start },
                },
                Outer::WaitSecond { a, hello } => match Pin::new(hello).poll(cx) {
                    Poll::Pending => return Poll::Pending,
                    Poll::Ready(b) => {
                        let sum = *a + b;
                        *this = Outer::Done;
                        return Poll::Ready(sum);
                    }
                },
                Outer::Done => panic!("polled after completion"),
            }
        }
    }
}

// ---------- 動かす ----------

fn main() {
    let start = Instant::now();
    let v = block_on(Outer::Start);
    println!("result = {v}, elapsed = {:?}", start.elapsed());
}

// ---------- 以下1bから再掲 ----------

enum Hello {
    Start,
    WaitFirst(TimerFuture),  // 停止地点1で待っている
    WaitSecond(TimerFuture), // 停止地点2で待っている
    Done,
}

impl Future for Hello {
    type Output = u32;

    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<u32> {
        // TimerFuture も Hello も自己参照を持たない（Unpin）ので、普通の &mut として扱える
        let this = &mut *self;
        loop {
            match this {
                Hello::Start => {
                    println!("hello: start");
                    *this = Hello::WaitFirst(TimerFuture::new(Duration::from_millis(500)));
                }
                Hello::WaitFirst(timer) => match Pin::new(timer).poll(cx) {
                    // ここで関数から抜ける
                    // 関数から抜けて
                    Poll::Pending => return Poll::Pending, 
                    Poll::Ready(()) => {
                        println!("hello: 0.5s");
                        *this = Hello::WaitSecond(TimerFuture::new(Duration::from_millis(500)));
                    }
                },
                Hello::WaitSecond(timer) => match Pin::new(timer).poll(cx) {
                    Poll::Pending => return Poll::Pending,
                    Poll::Ready(()) => {
                        println!("hello: 1.0s");
                        *this = Hello::Done;
                        return Poll::Ready(42);
                    }
                },
                Hello::Done => panic!("polled after completion"),
            }
        }
    }
}

// 「Futureをpollしてみて、まだなら完了の知らせが来るまで眠り、知らせが来たらもう一度pollする」
// を、完了するまで繰り返す関数
// Waker: 知らせ, park: 眠る
fn block_on<F: Future>(fut: F) -> F::Output {
    // poll するには Pin が必要(1.5で詳述)
    let mut fut = std::pin::pin!(fut);

    // Waker: 「起こす」ためのハンドラ
    // ThreadWaker: Wake traitを実装. 
    // Wake: 起こされたらやることを実装するトレイト
    // ThreadWaker: Wakeを実装しており、引数で渡されたスレッドを起こす
    let waker = Waker::from(Arc::new(ThreadWaker(thread::current())));
    let mut cx = Context::from_waker(&waker);
    loop {
        match fut.as_mut().poll(&mut cx) { // helloのpollが呼ばれる -> 最初のTimerFuture::newまで進む
            Poll::Ready(v) => return v,
            Poll::Pending => {
                println!("  [block_on] Pending -> park");
                thread::park(); // wake されるまで眠る(mainスレッド)
            }
        }
    }
}

/// wake されたら block_on のスレッドを起こす Waker
/// タイマースレッドから呼ばれる
struct ThreadWaker(Thread);

impl Wake for ThreadWaker {
    fn wake(self: Arc<Self>) {
        println!("  [wake] unpark");
        self.0.unpark();
    }
}

/// 時間を測るためのタイマースレッドと Future(TimerFuture) の間で共有する状態
struct Shared {
    done: bool,
    waker: Option<Waker>, // 完了したら起こす処理
}

// TimerFuture: 作ってから500msたったら完了するFuture
// 500msまではdoneがfalse, それ以降はtrueになる
pub struct TimerFuture {
    shared: Arc<Mutex<Shared>>,
}

impl Future for TimerFuture {
    type Output = ();
    // 完了したかどうかにnon-blockingで答える(Futureそのもの)
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
        println!("  [poll] TimerFuture");
        let mut s = self.shared.lock().unwrap();
        if s.done {
            Poll::Ready(())
        } else {
            // 待つ必要がある：Waker を預けてすぐ戻る（ここでブロックしない）
            s.waker = Some(cx.waker().clone());
            Poll::Pending
        }
    }
}

impl TimerFuture {
    pub fn new(dur: Duration) -> Self {
        // wakerは最初入っていない
        // TimerFuture::pollが呼ばれるとSomeにセットされる
        let shared = Arc::new(Mutex::new(Shared { done: false, waker: None }));
        let s2 = shared.clone();
        // 時間を測るためのスレッドを立てる
        thread::spawn(move || {
            thread::sleep(dur);
            let mut s = s2.lock().unwrap();
            s.done = true;
            if let Some(w) = s.waker.take() {
                w.wake(); // 「もう一度 poll して」と知らせる
            }
        });
        TimerFuture { shared }
    }
}



/*
block_on ──(Context に入れて poll)──▶ hello ──(同じ Context で poll)──▶ TimerFuture
   ▲                                                                       │
   │                                                                 (Shared に書く)
   │                                                                       ▼
   └────────────(wake → unpark)───────────────────────────────── タイマースレッド

   block_onからTimerFutureまで: ContextでWakerを運ぶ
   TimerFutureからタイマースレッド: SharedでWakerを運ぶ
   タイマースレッドからblock_on: wakeでWakerを運ぶ
 */