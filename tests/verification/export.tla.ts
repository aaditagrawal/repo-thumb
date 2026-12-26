// main.ts: only the current render can commit; older font promises stutter.
let pending = true;
let rendered = false;
let exporting = false;
let disabled = true;

export function scheduleRender() {
  pending = true;
  rendered = false;
  disabled = true;
}

export function finishRender(success: boolean) {
  if (!pending) return;
  pending = false;
  if (success) {
    rendered = true;
    disabled = exporting;
  }
}

export function download() {
  if (disabled || exporting) return;
  exporting = true;
  disabled = true;
}

export function finishExport() {
  if (!exporting) return;
  exporting = false;
  disabled = !rendered;
}

export const downloadOnlyReadyPreview = () =>
  disabled === (exporting || !rendered);
