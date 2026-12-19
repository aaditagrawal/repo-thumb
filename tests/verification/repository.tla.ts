import { parseRepository } from "../../src/model";

let input = "";
let normalized = "";
let reloaded = "";

export function enter(
  name: "A/b" | "A/b.git" | "A/b.GIT.git" | "A/.git.git" | "A/.github" | "A/..",
) {
  if (input) return;
  input = name;
  try {
    normalized = parseRepository(input);
    reloaded = parseRepository(normalized);
  } catch {
    // An invalid original input is fine. Rejecting a normalized name isn't.
  }
}

export const stableIdentity = () => normalized === reloaded;
export const acceptsOrdinaryNames = () =>
  ((input !== "A/b" && input !== "A/b.git") || normalized === "A/b") &&
  (input !== "A/.github" || normalized === "A/.github");
export const rejectsDots = () => input !== "A/.." || normalized === "";
