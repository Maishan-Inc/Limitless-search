import test from "node:test";
import assert from "node:assert/strict";
import { INITIAL_READER_CONTROLS, READER_LOCK_HIDE_MS, readerControlsReducer, ReaderTapTracker, type ReaderPointer } from "../../src/lib/manga/reader-controls";

const pointer = (patch: Partial<ReaderPointer> = {}): ReaderPointer => ({ id: 1, x: 100, y: 200, time: 1000, scrollX: 0, scrollY: 0, primary: true, button: 0, ...patch });

test("unlocked taps toggle both GUI panels and the small lock", () => {
  const hidden = readerControlsReducer(INITIAL_READER_CONTROLS, { type: "tap", now: 100 });
  assert.equal(hidden.visible, false); assert.equal(hidden.lockVisible, false); assert.equal(hidden.locked, false);
  assert.deepEqual(readerControlsReducer(hidden, { type: "tap", now: 200 }), INITIAL_READER_CONTROLS);
});

test("locking hides GUI and schedules the small lock to disappear after exactly three seconds", () => {
  const locked = readerControlsReducer(INITIAL_READER_CONTROLS, { type: "lock", now: 1000 });
  assert.equal(READER_LOCK_HIDE_MS, 3000);
  assert.deepEqual(locked, { visible: false, locked: true, lockVisible: true, hideLockAt: 4000 });
  const hidden = readerControlsReducer(locked, { type: "timeout", deadline: 4000 });
  assert.deepEqual(hidden, { visible: false, locked: true, lockVisible: false, hideLockAt: null });
  assert.equal(readerControlsReducer(hidden, { type: "tap", now: 5000 }).locked, true);
  assert.deepEqual(readerControlsReducer(hidden, { type: "lock", now: 5000 }), INITIAL_READER_CONTROLS);
});

test("a locked tap reveals only the lock and an old timer cannot hide a new reveal", () => {
  const locked = readerControlsReducer(INITIAL_READER_CONTROLS, { type: "lock", now: 1000 });
  const revealed = readerControlsReducer(locked, { type: "tap", now: 3500 });
  assert.deepEqual(revealed, { visible: false, locked: true, lockVisible: true, hideLockAt: 6500 });
  assert.strictEqual(readerControlsReducer(revealed, { type: "timeout", deadline: 4000 }), revealed);
  assert.equal(readerControlsReducer(revealed, { type: "timeout", deadline: 6500 }).lockVisible, false);
});

test("scroll and swipe dismiss a revealed lock and never show a hidden GUI or unlock it", () => {
  const locked = readerControlsReducer(INITIAL_READER_CONTROLS, { type: "lock", now: 1000 });
  const scrolled = readerControlsReducer(locked, { type: "gesture" });
  assert.deepEqual(scrolled, { visible: false, locked: true, lockVisible: false, hideLockAt: null });
  assert.strictEqual(readerControlsReducer(scrolled, { type: "gesture" }), scrolled);
  const hidden = readerControlsReducer(INITIAL_READER_CONTROLS, { type: "tap", now: 0 });
  assert.strictEqual(readerControlsReducer(hidden, { type: "gesture" }), hidden);
});

test("small tap jitter is accepted and a long press or right click cannot toggle the GUI", () => {
  const tracker = new ReaderTapTracker();
  tracker.begin(pointer()); tracker.move(pointer({ x: 105, y: 206, time: 1020 }));
  assert.equal(tracker.finish(pointer({ x: 105, y: 206, time: 1100 })), true);
  tracker.begin(pointer()); assert.equal(tracker.finish(pointer({ time: 1451 })), false);
  tracker.begin(pointer({ button: 2 })); assert.equal(tracker.finish(pointer({ time: 1100 })), false);
  tracker.begin(pointer({ primary: false })); assert.equal(tracker.finish(pointer({ time: 1100 })), false);
});

test("dragging away and back, scrolling, cancellation and a second finger never become taps", () => {
  const tracker = new ReaderTapTracker();
  tracker.begin(pointer()); tracker.move(pointer({ x: 180, time: 1020 })); assert.equal(tracker.finish(pointer({ time: 1100 })), false);
  tracker.begin(pointer()); assert.equal(tracker.finish(pointer({ scrollY: 100, time: 1100 })), false);
  tracker.begin(pointer()); tracker.cancel(); assert.equal(tracker.finish(pointer({ time: 1100 })), false);
  tracker.begin(pointer()); tracker.begin(pointer({ id: 2, primary: false })); assert.equal(tracker.finish(pointer({ time: 1100 })), false);
  tracker.begin(pointer()); assert.equal(tracker.finish(pointer({ id: 2, time: 1100 })), false);
  tracker.begin(pointer()); assert.equal(tracker.finish(pointer({ time: 1100 })), true);
});
