import { DesignLibrary } from "../../src/lib/library";
import { defaultDesign } from "../../src/model";

// Tab A owns the default cover; tab B only changes the second cover.
const first = defaultDesign.repository;
const second = "owner/second";
const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem(key: string, value: string) {
    values.set(key, value);
  },
};
let failure = "none";
const tab = new DesignLibrary({
  getItem(key) {
    if (failure === "read") throw new Error("Blocked");
    return storage.getItem(key);
  },
  setItem(key, value) {
    if (failure === "write") throw new Error("Quota");
    storage.setItem(key, value);
  },
});
let firstSaved = false;
let secondSaved = false;

export function otherTab(save: boolean) {
  const other = new DesignLibrary(storage);
  if (save) other.save(defaultDesign);
  else other.remove(first);
  firstSaved = save;
}

export function edit(save: boolean, fault: "none" | "read" | "write") {
  failure = fault;
  if (save) tab.save({ ...defaultDesign, repository: second });
  else tab.remove(second);
  secondSaved = save;
  failure = "none";
}

export const keepsOtherSaves = () =>
  !firstSaved || new DesignLibrary(storage).get(first) !== undefined;
export const respectsOtherDeletions = () =>
  firstSaved || new DesignLibrary(storage).get(first) === undefined;
export const keepsLocalEdits = () =>
  (tab.get(second) !== undefined) === secondSaved;
