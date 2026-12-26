import { generateColors, titleLines } from "../../src/model";
import { rgb, sampleMesh } from "../../src/render/gradient";
import { mesh } from "../../src/mesh";

let text = "";
let width = 0;
let lines: string[] = [];
let colorsValid = true;

const measure = (value: string) => Array.from(value).length;

export function wrap(name: "a-b_c" | "🚀hello" | "xy\nz", limit: 1 | 2 | 5) {
  if (text) return;
  text = name;
  width = limit;
  lines = titleLines(text, measure, width);
  const { color, highlight } = generateColors(text);
  colorsValid = [color, highlight].every(
    (hex) =>
      /^#[a-f0-9]{6}$/.test(hex) &&
      rgb(hex).every((channel) => channel >= 0 && channel <= 255),
  );
}

export const fits = () => lines.every((line) => measure(line) <= width);
export const complete = () => lines.join("") === text.replaceAll("\n", "");
export const usableColors = () => colorsValid;

// Interpolation at a control point must reproduce the supplied mesh value.
export function controlPoint(x: 0 | 12 | 24, y: 0 | 8 | 16, channel: 0 | 1) {
  if (sampleMesh(mesh, x, y, channel) !== mesh[y][x][channel])
    throw new Error("Control point changed");
}
