use libc::c_void;
use std::ptr;

pub struct ExecutableMemory {
    address: *mut c_void,
    len: usize,
}

impl ExecutableMemory {
    pub fn new(code: &[u8]) -> ExecutableMemory {
        let len = code.len();
        let address = map_writable(len);
        unsafe { ptr::copy_nonoverlapping(code.as_ptr(), address.cast(), len) };
        make_executable(address, len);
        ExecutableMemory { address, len }
    }

    pub fn address(&self) -> *const c_void {
        self.address
    }
}

impl Drop for ExecutableMemory {
    fn drop(&mut self) {
        unsafe { libc::munmap(self.address, self.len) };
    }
}

// 読み書きできるメモリを、OSからもらう
fn map_writable(len: usize) -> *mut c_void {
    let protection = libc::PROT_READ | libc::PROT_WRITE;
    let flags = libc::MAP_PRIVATE | libc::MAP_ANONYMOUS;
    let address = unsafe { 
        libc::mmap(
            ptr::null_mut(), 
            len, 
            protection, 
            flags, 
            -1, 
            0) 
    };
    assert_ne!(address, libc::MAP_FAILED, "mmap に失敗");
    address
}

fn make_executable(address: *mut c_void, len: usize) {
    let protection = libc::PROT_READ | libc::PROT_EXEC;
    let result = unsafe { libc::mprotect(address, len, protection) };
    assert_eq!(result, 0, "mprotect に失敗");
}