export const READER_LOCK_HIDE_MS = 3000;
export const READER_TAP_DISTANCE = 12;
export const READER_TAP_DURATION_MS = 450;

export interface ReaderControls {
  visible: boolean;
  locked: boolean;
  lockVisible: boolean;
  hideLockAt: number | null;
}
export type ReaderControlsEvent =
  | { type: "tap" | "lock"; now: number }
  | { type: "gesture" }
  | { type: "timeout"; deadline: number };
export const INITIAL_READER_CONTROLS: ReaderControls = { visible: true, locked: false, lockVisible: true, hideLockAt: null };

export function readerControlsReducer(state: ReaderControls, event: ReaderControlsEvent): ReaderControls {
  if (event.type === "gesture") return state.lockVisible ? { ...state, lockVisible: false, hideLockAt: null } : state;
  if (event.type === "timeout") return state.locked && state.hideLockAt === event.deadline ? { ...state, lockVisible: false, hideLockAt: null } : state;
  if (event.type === "lock" && state.locked) return { ...INITIAL_READER_CONTROLS };
  if (state.locked || event.type === "lock") return { visible: false, locked: true, lockVisible: true, hideLockAt: event.now + READER_LOCK_HIDE_MS };
  return { visible: !state.visible, locked: false, lockVisible: !state.visible, hideLockAt: null };
}

export interface ReaderPointer {
  id: number; x: number; y: number; time: number;
  scrollX: number; scrollY: number;
  primary: boolean; button: number;
}

/** Once dragged, scrolled, cancelled or pinched, returning to the start cannot become a tap. */
export class ReaderTapTracker {
  private start?: ReaderPointer;
  private moved = false;
  begin(pointer: ReaderPointer) {
    if (!pointer.primary || pointer.button !== 0 || this.start) { this.cancel(); return; }
    this.start = pointer; this.moved = false;
  }
  move(pointer: ReaderPointer) {
    const start = this.start;
    if (!start || start.id !== pointer.id) return false;
    if (Math.hypot(pointer.x - start.x, pointer.y - start.y) > READER_TAP_DISTANCE || Math.abs(pointer.scrollX - start.scrollX) > 3 || Math.abs(pointer.scrollY - start.scrollY) > 3) this.moved = true;
    return this.moved;
  }
  finish(pointer: ReaderPointer): boolean {
    const start = this.start;
    this.move(pointer);
    const tap = !!start && start.id === pointer.id && pointer.primary && !this.moved && pointer.time >= start.time && pointer.time - start.time <= READER_TAP_DURATION_MS;
    this.cancel(); return tap;
  }
  cancel() { this.start = undefined; this.moved = false; }
}
