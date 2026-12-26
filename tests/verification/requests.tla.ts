// main.ts: requestVersion is represented by the slot holding its token.
// latest records the user's intent independently of token ownership.
let pending: string[] = [];
let latest = -1;
let owner = -1;
let disposed = false;
let loading = false;
let loadingMessage = false;
let staleResult = false;

export function start(kind: "github" | "file") {
  if (disposed || pending.length === 2 || (kind === "github" && loading))
    return;
  if (kind === "file") cancelRequest();
  latest = pending.length;
  owner = pending.length;
  pending.push(kind);
  if (kind === "github") {
    loading = true;
    loadingMessage = true;
  }
}

function cancelRequest() {
  owner = -1;
  if (loading) loadingMessage = false;
  loading = false;
}

export function reset() {
  if (disposed) return;
  latest = -1;
  cancelRequest();
  loadingMessage = false;
}

export function finish(slot: 0 | 1, success: boolean) {
  const kind = pending[slot];
  if (!kind) return;
  pending[slot] = "";
  if (owner !== slot || disposed) return;
  if (kind === "github") {
    loading = false;
    loadingMessage = false;
  }
  // A success replaces the design, a failure surfaces an error.
  staleResult = slot !== latest;
  if (success) {
    cancelRequest();
    loadingMessage = false;
  }
}

export function pageHide() {
  disposed = true;
  latest = -1;
  cancelRequest();
}

export function restore() {
  disposed = false;
}

export const onlyLatestResult = () => !staleResult;
export const noOrphanLoadingMessage = () =>
  disposed || !loadingMessage || loading;
