// Bounds how long we wait on a promise we can't cancel (a Workers AI call, a
// PDF conversion). Without this, a hung upstream call leaves the candidate's
// request waiting forever: on 2026-12-03 the CV model call sat for ~235s
// before erroring, or never returned at all, leaving rows stuck at `parsing`.
export class TimeoutError extends Error {
  constructor(public readonly label: string, public readonly ms: number) {
    super(`${label} timed out after ${ms}ms`);
    this.name = "TimeoutError";
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(label, ms)), Math.max(0, ms));
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}
