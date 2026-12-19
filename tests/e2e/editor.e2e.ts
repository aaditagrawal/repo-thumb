import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Download PNG" }),
  ).toBeEnabled();
});

test("reports only persisted covers as saved", async ({ page }) => {
  expect(await page.locator("#save-status").textContent()).toBe("Not saved");
  await page.locator("#title").fill("stored");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#title")).toHaveValue("stored");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
});

test("reload restores edits to a shared cover", async ({ page }) => {
  const link = Buffer.from(
    JSON.stringify({ repository: "owner/shared" }),
  ).toString("base64url");
  await page.goto(`/?source=test#design=${link}`);
  await expect(page.locator("#title")).toHaveValue("shared");
  await page.locator("#title").fill("saved edit");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  expect(await page.locator("#title").inputValue()).toBe("saved edit");
  expect(new URL(page.url()).search).toBe("?source=test");
});

test("a late clipboard denial cannot put an old cover in the URL", async ({
  page,
}) => {
  await page.evaluate(() => {
    navigator.clipboard.writeText = () =>
      new Promise((_, reject) => {
        window.addEventListener("deny", () => reject(new Error("Denied")), {
          once: true,
        });
      });
  });
  await page.locator("#share-button").click();
  await page.locator("#title").fill("newer edit");
  await page.evaluate(() => window.dispatchEvent(new Event("deny")));
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  expect(new URL(page.url()).hash).toBe("");
});

test("reopening the active row during debounce keeps the newest edit", async ({
  page,
}) => {
  await page.locator("#title").fill("stored");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.evaluate(() => {
    const title = document.querySelector<HTMLInputElement>("#title")!;
    title.value = "pending";
    title.dispatchEvent(new Event("input"));
    document.querySelector<HTMLButtonElement>(".library-item")!.click();
  });
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  expect(await page.locator("#title").inputValue()).toBe("pending");
});

test("out-of-order recipe reads keep the last selection", async ({ page }) => {
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      if (this.name !== "first.json") return read.call(this);
      return new Promise((resolve) =>
        window.addEventListener(
          "finish-read",
          () => resolve(JSON.stringify({ repository: "owner/first" })),
          { once: true },
        ),
      );
    };
  });
  const picker = page.locator("#recipe-file");
  for (const name of ["first", "second"]) {
    await picker.setInputFiles({
      name: `${name}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ repository: `owner/${name}` })),
    });
  }
  await expect(page.locator("#title")).toHaveValue("second");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-read")));
  expect(await page.locator("#title").inputValue()).toBe("second");
});

test("a cancelled lookup leaves no loading message on restore", async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(window, "fetch", {
      value: (_: string, { signal }: RequestInit) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => reject(signal.reason));
        }),
    });
  });
  await page.locator("#load-button").click();
  await expect(page.locator("#repo-status")).toHaveText("Loading repository…");
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(page.locator("#load-button")).toBeEnabled();
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  expect(await page.locator("#repo-status").isHidden()).toBe(true);
});

test("finishing a PNG cannot enable download before the next preview", async ({
  page,
}) => {
  const state = await page.evaluate(async () => {
    const download =
      document.querySelector<HTMLButtonElement>("#download-button")!;
    const title = document.querySelector<HTMLInputElement>("#title")!;
    const encoder = new Promise<BlobCallback>((resolve) => {
      HTMLCanvasElement.prototype.toBlob = (callback) => resolve(callback);
    });
    download.click();
    const finish = await encoder;
    // Observe after the export's finally block, before the edit's scheduled frame.
    const beforeRender = new Promise((resolve) =>
      requestAnimationFrame(() =>
        resolve({
          disabled: download.disabled,
          label: download.querySelector("span")?.textContent,
        }),
      ),
    );
    title.value = "new preview";
    title.dispatchEvent(new Event("input"));
    finish(null);
    return beforeRender;
  });
  expect(state).toEqual({ disabled: true, label: "Download PNG" });
  await expect(page.locator("#download-button")).toBeEnabled();
});

test("renders, shuffles colors, edits text, and keeps the layout inside the viewport", async ({
  page,
}) => {
  const previous = await page.locator("#color").inputValue();
  await page.getByRole("button", { name: "Shuffle colors" }).click();
  await expect(page.locator("#color")).not.toHaveValue(previous);
  await page
    .getByRole("textbox", { name: "Repository name", exact: true })
    .fill("A much longer project name");
  await expect(page.locator("#preview")).toHaveAttribute(
    "aria-label",
    /A much longer project name/,
  );
  await expect(
    page.getByRole("button", { name: "Download PNG" }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("loads GitHub data and preserves the current design after a lookup error", async ({
  page,
}) => {
  await page.route("https://api.github.com/repos/owner/project", (route) =>
    route.fulfill({ json: { full_name: "owner/project", language: "Rust" } }),
  );
  await page
    .getByRole("textbox", { name: "GitHub repository" })
    .fill("owner/project");
  await page.getByRole("button", { name: "Load repository" }).click();
  await expect(page.locator("#title")).toHaveValue("project");
  await expect(page.getByLabel("Language", { exact: true })).toHaveValue(
    "Rust",
  );
  await page.route("https://api.github.com/repos/owner/missing", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page
    .getByRole("textbox", { name: "GitHub repository" })
    .fill("owner/missing");
  await page.getByRole("button", { name: "Load repository" }).click();
  await expect(page.locator("#repo-status")).toBeVisible();
  await expect(page.locator("#title")).toHaveValue("project");
  await page
    .getByRole("button", { name: /Continue with manual details/ })
    .click();
  await expect(page.locator("#title")).toHaveValue("missing");
});

test("exports a real 2x PNG and a portable recipe", async ({ page }) => {
  await page
    .getByRole("combobox", { name: "PNG resolution" })
    .selectOption("2");
  const image = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const downloaded = await image;
  const path = await downloaded.path();
  if (!path) throw new Error("Download missing");
  const bytes = await readFile(path);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(bytes.readUInt32BE(16)).toBe(2560);
  expect(bytes.readUInt32BE(20)).toBe(1280);
  const recipe = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export recipe/ }).click();
  const recipePath = await (await recipe).path();
  if (!recipePath) throw new Error("Recipe missing");
  const data = JSON.parse(await readFile(recipePath, "utf8"));
  expect(data.version).toBe(1);
  expect(data.repository).toBe("aaditagrawal/fc-menu");
});

test("imports recipes, persists changes, and removes saved designs", async ({
  page,
}) => {
  await page.locator("#recipe-file").setInputFiles({
    name: "cover.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        repository: "owner/hello",
        title: "hello <world>",
        language: "Python",
        color: "#a4df72",
        highlight: "#d7f4b6",
      }),
    ),
  });
  await expect(page.locator("#title")).toHaveValue("hello <world>");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#title")).toHaveValue("hello <world>");
  const open = page.getByRole("button", {
    name: "Open saved owner/hello design",
  });
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await expect(open).toBeFocused();
  // Remove while another autosave is queued. It must stay removed after that delay.
  await page.locator("#title").fill("Updated title");
  await page
    .getByRole("button", { name: "Remove saved owner/hello design" })
    .click();
  await expect(
    page.getByRole("button", { name: "Open saved owner/hello design" }),
  ).toHaveCount(0);
  await expect(page.locator("#save-status")).toHaveText("Not saved");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Open saved owner/hello design" }),
  ).toHaveCount(0);
});

test("resumes a queued render after returning from the back-forward cache", async ({
  page,
}) => {
  await page.evaluate(() => {
    const title = document.querySelector("#title");
    if (!(title instanceof HTMLInputElement)) throw new Error("Missing title");
    title.value = "restored-frame";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await expect(
    page.getByRole("button", { name: "Download PNG" }),
  ).toBeEnabled();
  await expect(page.locator("#preview")).toHaveAttribute(
    "aria-label",
    /restored-frame/,
  );
});

test("works when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    }),
  );
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Download PNG" }),
  ).toBeEnabled();
  await page.locator("#title").fill("offline-ready");
  await expect(page.locator("#save-status")).toHaveText(
    "Export a recipe to save",
  );
});

test("has no serious accessibility violations", async ({ page }) => {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(result.violations).toEqual([]);
});

test("the frame stays visible while the scroll cue follows available content", async ({
  page,
}) => {
  const cue = page.getByRole("button", { name: "Scroll down", exact: true });
  await expect(cue).toBeVisible();
  await cue.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);

  // The lower frame remains anchored to the viewport after scrolling.
  const frame = await page.evaluate(() => {
    const style = getComputedStyle(document.body, "::after");
    return {
      position: style.position,
      bottom: style.bottom,
      border: parseFloat(style.borderBottomWidth),
      blocksClicks: style.pointerEvents !== "none",
    };
  });
  expect(frame).toMatchObject({
    position: "fixed",
    bottom: "0px",
    blocksClicks: false,
  });
  expect(frame.border).toBeGreaterThan(0);

  await page.evaluate(() =>
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "instant",
    }),
  );
  await expect(cue).toBeHidden();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(cue).toBeVisible();

  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Missing viewport");
  await page.setViewportSize({ width: viewport.width, height: 3000 });
  await expect(cue).toBeHidden();
  await page.setViewportSize(viewport);
  await expect(cue).toBeVisible();
});

test("the paper surface fills wide and tall viewports inside a thin frame", async ({
  page,
}) => {
  for (const viewport of [
    { width: 2560, height: 1440 },
    { width: 3200, height: 1800 },
    { width: 1440, height: 2200 },
  ]) {
    await page.setViewportSize(viewport);
    const bounds = await page.locator(".app-shell").boundingBox();
    if (!bounds) throw new Error("Missing app surface");
    const frame = await page.evaluate(() =>
      parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--frame-size",
        ),
      ),
    );
    expect(bounds.x).toBeCloseTo(frame, 0);
    expect(bounds.width).toBeCloseTo(viewport.width - frame * 2, 0);
    expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(
      viewport.height - frame - 1,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await expect(
    page.getByRole("button", { name: "Scroll down", exact: true }),
  ).toBeHidden();
});
