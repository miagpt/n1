/**
 * Сквозной тест демо-сборки: тот же артефакт, что публикуется на GitHub Pages.
 *
 *   npm run build:static
 *   npm run serve          # http://localhost:4173/n1/
 *   npm run test:ui
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ensureLibs, launch } from "./lib/chromium.mjs";

ensureLibs();

const base = process.env.BASE_URL || "http://localhost:4173/n1/";
const browser = await launch();
const problems = [];
let expect404 = false;

const watch = (page) => {
  page.on("pageerror", (error) => problems.push("pageerror: " + error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text().slice(0, 160);
    // Навигация на заведомо несуществующий адрес ожидаемо даёт 404 в консоли.
    if (expect404 && /status of 404/.test(text)) return;
    problems.push("console: " + text);
  });
};

const step = async (name, run) => {
  process.stdout.write(`· ${name}\n`);
  await run();
};

const budget = (page) =>
  page.locator(".budget input").inputValue().then(Number);

try {
  await step("вёрстка на 1440/390/360 без переполнения", async () => {
    for (const width of [1440, 390, 360]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      watch(page);
      await page.goto(base, { waitUntil: "networkidle" });
      await page.locator(".metrics").waitFor();
      assert.equal(await page.locator(".task").count(), 8);
      assert.match(await page.locator(".metrics").innerText(), /50/);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.ok(overflow <= 0, `горизонтальная прокрутка ${width}px: ${overflow}`);
      await page.close();
    }
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator(".metrics").waitFor();

  await step("демо-проект и пересчёт бюджета", async () => {
    assert.equal(await budget(page), 40);
    assert.match(await page.locator(".caption").innerText(), /Занято 97,5%/);
    await page.getByRole("button", { name: "Увеличить бюджет" }).click();
    assert.equal(await budget(page), 41);
    const field = page.getByLabel("Часы бюджета");
    await field.fill("12");
    await field.blur();
    assert.equal(await budget(page), 12);
    await page.getByRole("button", { name: "Увеличить бюджет" }).click();
    await page.getByRole("button", { name: "Уменьшить бюджет" }).click();
    await page.getByLabel("Часы бюджета").fill("40");
    await page.getByLabel("Часы бюджета").blur();
    assert.equal(await page.locator(".step").count(), 6);
  });

  await step("сравнение сценариев и применение", async () => {
    await page.getByRole("button", { name: /Сравнить сценарии/ }).click();
    await page.getByText(/Альтернативный бюджет/).waitFor();
    const dialog = page.locator("dialog");
    await dialog.getByRole("button", { name: /Применить 48 ч/ }).click();
    assert.equal(await budget(page), 48);
    assert.match(await page.locator(".notice").innerText(), /Бюджет изменён/);
    assert.ok((await page.locator(".step").count()) >= 6);
  });

  await step("добавление, правка и защита зависимостей", async () => {
    await page.getByRole("button", { name: "Добавить задачу" }).first().click();
    await page.getByLabel("Название").fill("Ручная задача");
    await page.getByLabel("Часы", { exact: true }).fill("2");
    await page.getByLabel("Ценность", { exact: true }).fill("1");
    await page.getByRole("button", { name: "Добавить", exact: true }).click();
    await page.getByText("Ручная задача", { exact: true }).first().waitFor();
    assert.equal(await page.locator(".task").count(), 9);

    // A — корень зависимостей: удаление должно быть заблокировано.
    await page.locator(".task").filter({ hasText: "Авторизация" }).click();
    const remove = page.getByRole("button", { name: "Удалить" });
    assert.equal(await remove.isDisabled(), true);
    assert.match(await page.locator("dialog").innerText(), /Удаление недоступно/);
    await page.getByLabel("Часы", { exact: true }).fill("7");
    await page.getByRole("button", { name: "Применить" }).click();
    await page
      .locator(".task")
      .filter({ hasText: "Авторизация" })
      .getByText("7 ч")
      .waitFor();
  });

  await step("черновик переживает перезагрузку", async () => {
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Ручная задача", { exact: true }).first().waitFor();
    assert.equal(await budget(page), 48);
  });

  await step("импорт: ошибка и успешная загрузка", async () => {
    await page.getByRole("button", { name: /Импорт/ }).click();
    await page.getByRole("textbox", { name: "JSON" }).fill("{}");
    await page.getByRole("button", { name: "Загрузить JSON" }).click();
    assert.match(
      await page.locator("dialog [role=alert]").innerText(),
      /Бюджет/,
    );

    const file = path.join(os.tmpdir(), "scopecut-import.json");
    await fs.writeFile(
      file,
      JSON.stringify({
        budget: 6,
        tasks: [
          { id: "X", title: "Основа", hours: 2, value: 3, deps: [] },
          { id: "Y", title: "Запуск", hours: 3, value: 7, deps: ["X"] },
        ],
      }),
      "utf8",
    );
    await page.getByLabel("Файл JSON").setInputFiles(file);
    await page.getByRole("button", { name: "Загрузить JSON" }).click();
    await page.getByText("Основа", { exact: true }).first().waitFor();
    assert.equal(await budget(page), 6);
    assert.equal(await page.locator(".task").count(), 2);
  });

  await step("экспорт JSON и Markdown", async () => {
    await page.getByRole("button", { name: /Экспорт/ }).click();
    const jsonEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /JSON · весь проект/ }).click();
    const jsonPath = await (await jsonEvent).path();
    const exported = JSON.parse(await fs.readFile(jsonPath, "utf8"));
    assert.equal(exported.budget, 6);
    assert.equal(exported.tasks.length, 2);

    const mdEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /Markdown · чек-лист/ }).click();
    const md = await fs.readFile(await (await mdEvent).path(), "utf8");
    assert.match(md, /# План релиза/);
    assert.match(md, /- \[ \] X\. Основа/);
    await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  });

  await step("ссылка на план открывается в чистом профиле", async () => {
    await page.getByRole("button", { name: "Поделиться" }).click();
    const link = await page.getByLabel("Ссылка на план").inputValue();
    assert.match(link, /#p=/);
    assert.ok(link.length < 8000, `ссылка слишком длинная: ${link.length}`);
    const fresh = await browser.newContext({ viewport: { width: 1024, height: 800 } });
    const shared = await fresh.newPage();
    watch(shared);
    await shared.goto(link, { waitUntil: "networkidle" });
    await shared.locator(".metrics").waitFor();
    assert.equal(await shared.locator(".task").count(), 2);
    assert.match(await shared.locator(".notice").innerText(), /по ссылке/);
    await fresh.close();
    await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  });

  await step("отмена действия после очистки бэклога", async () => {
    await page.getByRole("button", { name: "Управление проектом" }).click();
    await page.getByRole("button", { name: "Очистить бэклог" }).click();
    assert.equal(await page.locator(".task").count(), 0);
    await page.getByRole("button", { name: /Отменить/ }).click();
    assert.equal(await page.locator(".task").count(), 2);
  });

  await step("горячая клавиша сохранения", async () => {
    await page.keyboard.press("Control+s");
    await page.getByText(/Ссылка содержит весь проект/).waitFor();
    await page.getByRole("button", { name: "Закрыть", exact: true }).click();
  });

  await step("удаление данных", async () => {
    await page.getByRole("button", { name: "Управление проектом" }).click();
    await page.getByRole("button", { name: "Удалить все данные" }).click();
    await page.getByRole("button", { name: "Удалить", exact: true }).click();
    await page.getByText(/Данные удалены/).waitFor();
    assert.equal(await page.locator(".task").count(), 0);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".metrics").waitFor();
    assert.equal(await page.locator(".task").count(), 0);
    assert.equal(await page.getByText("Бэклог пуст").count(), 1);
  });

  await step("офлайн-режим после установки service worker", async () => {
    await page.goto(base, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => navigator.serviceWorker?.controller !== null,
      undefined,
      { timeout: 15000 },
    );
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "План релиза" }).waitFor();
    await context.setOffline(false);
  });

  await step("404 отдаётся как страница приложения", async () => {
    expect404 = true;
    const response = await page.goto(base + "no-such-page", {
      waitUntil: "domcontentloaded",
    });
    assert.equal(response.status(), 404);
    assert.match(await page.locator("body").innerText(), /404/);
  });

  assert.deepEqual(problems, [], "ошибки в консоли браузера");
  console.log("\nE2E: все сценарии прошли");
} finally {
  await browser.close();
}
