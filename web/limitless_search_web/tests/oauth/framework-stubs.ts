// Service integration tests supply cookies explicitly. Framework-only entry
// points must fail if a test accidentally starts relying on a Next request.
export function cookies(): never { throw new Error("A Next request is required"); }
export function headers(): never { throw new Error("A Next request is required"); }
export function redirect(): never { throw new Error("A Next request is required"); }
