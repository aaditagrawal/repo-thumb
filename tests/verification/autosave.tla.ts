// main.ts: one repository, one pending save and one clipboard request.
// Strings stand for distinct complete designs, "" for no design.
let draft = "";
let saved = "";
let link = "";
let copy = "";
let status = "";
let latestEdit = "";

export function open(source: "default" | "saved" | "link") {
  if (draft) return;
  if (source === "saved") saved = "original";
  if (source === "link") link = "shared";
  draft = link || saved || "default";
  status = draft === saved ? "saved" : "unsaved";
}

function scheduleSave() {
  link = "";
  status = "saving";
}

export function edit(title: "a" | "b") {
  if (!draft) return;
  draft = title;
  latestEdit = title;
  scheduleSave();
}

export function persist() {
  if (status !== "saving") return;
  saved = draft;
  status = "saved";
}

export function reopen() {
  if (!saved) return;
  const next = status === "saving" ? draft : saved;
  persist();
  draft = next;
  scheduleSave();
}

export function remove() {
  if (!saved) return;
  saved = "";
  status = "unsaved";
}

export function beginCopy() {
  if (copy || !draft) return;
  copy = draft;
}

export function finishCopy(allowed: boolean) {
  if (!copy) return;
  if (!allowed && copy === draft) link = copy;
  copy = "";
}

export const savedMeansStored = () => status !== "saved" || saved === draft;
export const keepsLatestEdit = () => !latestEdit || draft === latestEdit;
export const reloadRestoresSave = () =>
  status !== "saved" || !saved || (link || saved) === saved;
