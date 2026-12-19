import { defaultDesign, validateDesign } from "../../src/model";
import { parseRecipe, serializeRecipe } from "../../src/lib/recipes";

let room = -1;
let spread = 100;
let intact = true;
let stable = true;

export function importRecipe(left: 0 | 1 | 2, width: 39 | 100 | 181) {
  if (room !== -1) return;
  room = left;
  const title = "a".repeat(140 - left);
  const label = "b".repeat(80 - left);
  const design = validateDesign({
    ...defaultDesign,
    title: title + "🚀",
    owner: label + "🚀",
    language: label + "🚀",
    spread: width,
  });
  const suffix = left === 2 ? "🚀" : "";
  intact =
    design.title === title + suffix &&
    design.owner === label + suffix &&
    design.language === label + suffix;
  spread = design.spread;
  const json = serializeRecipe(design);
  stable = serializeRecipe(parseRecipe(json)) === json;
}

export const preservesWholeCharacters = () => intact;
export const portable = () => stable && spread >= 40 && spread <= 180;
