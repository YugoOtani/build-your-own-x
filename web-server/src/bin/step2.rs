// ステップ2：複数タスクの executor
// block_onはFutureを一つしか持たない。何もしていない間はほかのタスクを進めたい。
// 実行キューからexecutorはpollし続け、Wakerは実行キューにそのタスクを戻す
use std::cell::RefCell;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Wake, Waker};
use std::thread;
use std::time::{Duration, Instant};

fn main() {
    let start = Instant::now();
    Executor::new().run(async move { // task 0
        for (name, ms) in [("A", 300u64), ("B", 100), ("C", 200)] { // task 1, 2, 3
            spawn(async move {
                for i in 1..=3 {
                    sleep(Duration::from_millis(ms)).await;
                    println!("{:>6.0?} task {name}: tick {i}", start.elapsed());
                }
            });
        }
    });
    println!("all done in {:?}", start.elapsed());
}

// ---------- タスク：Future + 「自分を実行キューに戻す」能力 ----------
type BoxFuture = Pin<Box<dyn Future<Output = ()> + Send>>;

struct Task {
    id: usize,
    future: Mutex<Option<BoxFuture>>, // 完了したら None
    queue: Sender<Arc<Task>>,         // 実行キュー（の送信側）
}

impl Wake for Task {
    // wake = 自分を実行キューに入れ直すこと。これがこのステップの核心
    fn wake(self: Arc<Self>) {
        let q = self.queue.clone();
        let _ = q.send(self);
    }
}

// ---------- executor ----------

#[derive(Clone)]
struct Spawner {
    queue: Sender<Arc<Task>>,
    live: Arc<AtomicUsize>, // 未完了のタスク数
    next_id: Arc<AtomicUsize>,
}

impl Spawner {
    fn spawn(&self, fut: impl Future<Output = ()> + Send + 'static) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let task = Arc::new(Task {
            id,
            future: Mutex::new(Some(Box::pin(fut))),
            queue: self.queue.clone(),
        });
        self.live.fetch_add(1, Ordering::SeqCst);
        self.queue.send(task).unwrap(); // 最初の1回は自分でキューに入れる
    }
}

thread_local! {
    // tokio::spawn のように、どこからでも spawn できるようにする
    static CURRENT: RefCell<Option<Spawner>> = const { RefCell::new(None) };
}

pub fn spawn(fut: impl Future<Output = ()> + Send + 'static) {
    CURRENT.with(|c| c.borrow().as_ref().expect("no runtime").spawn(fut));
}

struct Executor {
    ready: Receiver<Arc<Task>>,
    spawner: Spawner,
}

impl Executor {
    fn new() -> Self {
        let (tx, rx) = mpsc::channel();
        let spawner = Spawner {
            queue: tx,
            live: Arc::new(AtomicUsize::new(0)),
            next_id: Arc::new(AtomicUsize::new(0)),
        };
        Executor { ready: rx, spawner }
    }

    /// main のタスクを spawn し、全タスクが終わるまで回す
    fn run(self, main: impl Future<Output = ()> + Send + 'static) {
        CURRENT.with(|c| *c.borrow_mut() = Some(self.spawner.clone()));
        self.spawner.spawn(main);

        while self.spawner.live.load(Ordering::SeqCst) > 0 {
            // 実行できるタスクが来るまで眠る（ステップ3でここが epoll_wait になる）
            let task = self.ready.recv().unwrap();
            let mut slot = task.future.lock().unwrap();
            let Some(mut fut) = slot.take() else {
                continue; // 完了済みのタスクが余分に wake された
            };
            let waker = Waker::from(task.clone());
            let mut cx = Context::from_waker(&waker);
            println!("  [executor] poll task {}", task.id);
            match fut.as_mut().poll(&mut cx) {
                Poll::Pending => *slot = Some(fut), // 戻して次の wake を待つ
                Poll::Ready(()) => {
                    self.spawner.live.fetch_sub(1, Ordering::SeqCst);
                }
            }
        }
        CURRENT.with(|c| *c.borrow_mut() = None);
    }
}

// ---------- 以下、step1から再掲 ----------

struct Shared {
    done: bool,
    waker: Option<Waker>,
}

pub struct TimerFuture {
    shared: Arc<Mutex<Shared>>,
}

impl TimerFuture {
    pub fn new(dur: Duration) -> Self {
        let shared = Arc::new(Mutex::new(Shared { done: false, waker: None }));
        let s2 = shared.clone();
        thread::spawn(move || {
            thread::sleep(dur);
            let mut s = s2.lock().unwrap();
            s.done = true;
            if let Some(w) = s.waker.take() {
                w.wake();
            }
        });
        TimerFuture { shared }
    }
}

impl Future for TimerFuture {
    type Output = ();
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
        let mut s = self.shared.lock().unwrap();
        if s.done {
            Poll::Ready(())
        } else {
            s.waker = Some(cx.waker().clone());
            Poll::Pending
        }
    }
}

pub fn sleep(dur: Duration) -> TimerFuture {
    TimerFuture::new(dur)
}