import test from "node:test";
import assert from "node:assert/strict";
import { MAX_TASKS, demo, markdown, parse, solve, sum } from "../src/plan.ts";
import { decodeShare, encodeShare, readShare } from "../src/share.ts";

const t = (id, hours = 1, value = 1, deps = []) => ({
  id,
  title: id,
  hours,
  value,
  deps,
});
const run = (budget, tasks) => solve({ budget, tasks });

/** Полный перебор всех наборов — эталон для проверки точного решения. */
function brute(project) {
  const n = project.tasks.length;
  const index = new Map(project.tasks.map((task, i) => [task.id, i]));
  let best = { value: 0, hours: 0 };
  for (let mask = 0; mask < 1 << n; mask++) {
    let hours = 0;
    let value = 0;
    let valid = true;
    for (let i = 0; i < n && valid; i++) {
      if (!(mask & (1 << i))) continue;
      const task = project.tasks[i];
      if (task.deps.some((dep) => !(mask & (1 << index.get(dep)))))
        valid = false;
      hours += task.hours;
      value += task.value;
    }
    if (!valid || hours > project.budget) continue;
    if (value > best.value || (value === best.value && hours < best.hours))
      best = { value, hours };
  }
  return best;
}

test("dependency order and sensitivity", () => {
  const tasks = [t("B", 3, 7, ["A"]), t("A", 2, 3), t("C", 4, 8)];
  const result = run(5, tasks);
  assert.deepEqual(
    result.selected.map((task) => task.id),
    ["A", "B"],
  );
  assert.equal(result.value, 10);
  assert.equal(result.hours, 5);
  assert.equal(run(4, tasks).selected[0].id, "C");
  assert.equal(run(1, tasks).selected.length, 0);
});

test("cycle", () =>
  assert.throws(
    () => run(5, [t("A", 1, 2, ["B"]), t("B", 1, 2, ["A"])]),
    /Цикл/,
  ));

test("invalid data", () => {
  for (const bad of [
    [t("A"), t("A")],
    [t("A", 0)],
    [t("A", 1.2)],
    [t("A", 1, -1)],
    [t("A", 1, 1, ["Z"])],
    null,
    [],
    "text",
    { budget: 5, tasks: "нет" },
    { budget: 5, tasks: [{ ...t("A"), deps: [1] }] },
    { budget: 5, tasks: [{ ...t("A"), deps: ["A"] }] },
    { budget: 5, tasks: [{ ...t("A"), deps: ["B", "B"] }] },
    { budget: 5, tasks: [{ ...t("A"), title: "   " }] },
    { budget: 5, tasks: [{ ...t("A"), title: "x".repeat(101) }] },
    { budget: 5, tasks: [{ ...t("A"), id: "плохой id" }] },
    { budget: 0, tasks: [] },
    { budget: 2.5, tasks: [] },
  ])
    assert.throws(() => parse(bad));
  assert.throws(() => run(0, []));
});

test("empty, boundaries", () => {
  assert.equal(run(1, []).hours, 0);
  const many = Array.from({ length: MAX_TASKS + 1 }, (_, i) => t(String(i)));
  assert.throws(() => run(5, many));
  assert.equal(run(100, many.slice(1)).value, MAX_TASKS);
  assert.ok(run(5, many.slice(0, 16)).exact);
  assert.ok(!run(5, many.slice(0, 17)).exact);
  assert.equal(run(10_000, [t("A", 10_000, 10_000)]).value, 10_000);
});

test("shared dependency in both modes", () => {
  const group = [t("A"), t("B", 1, 3, ["A"]), t("C", 1, 3, ["A"])];
  for (const n of [0, 14])
    assert.equal(
      run(3, [
        ...group,
        ...Array.from({ length: n }, (_, i) => t(String(i), 10)),
      ]).value,
      7,
    );
});

test("exact solution matches full search", () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let round = 0; round < 120; round++) {
    const size = 1 + Math.floor(random() * 9);
    const tasks = [];
    for (let i = 0; i < size; i++) {
      const deps = [];
      for (let j = 0; j < i; j++) if (random() < 0.35) deps.push(tasks[j].id);
      tasks.push(
        t(
          "T" + i,
          1 + Math.floor(random() * 6),
          Math.floor(random() * 9),
          deps,
        ),
      );
    }
    const project = { budget: 1 + Math.floor(random() * 15), tasks };
    const got = solve(project);
    const want = brute(project);
    assert.equal(got.value, want.value, JSON.stringify(project));
    assert.equal(got.hours, want.hours, JSON.stringify(project));
    assert.equal(sum(got.selected, "hours"), got.hours);
  }
});

test("large project keeps invariants", () => {
  const tasks = Array.from({ length: MAX_TASKS }, (_, i) => ({
    id: "T" + i,
    title: "Задача " + i,
    hours: 1 + (i % 9),
    value: i % 7,
    deps: i > 2 && i % 5 === 0 ? ["T" + (i - 3)] : [],
  }));
  const result = solve({ budget: 120, tasks });
  assert.ok(!result.exact);
  assert.ok(result.hours <= 120);
  assert.equal(result.selected.length + result.omitted.length, MAX_TASKS);
  const ids = new Set(result.selected.map((task) => task.id));
  for (const task of result.selected)
    for (const dep of task.deps)
      assert.ok(ids.has(dep), "зависимость не выбрана");
  for (const task of result.omitted) assert.ok(task.reason.length > 0);
});

test("omitted tasks explain the reason", () => {
  const result = run(5, [t("A", 3, 5), t("B", 3, 4), t("C", 1, 1)]);
  const reasons = Object.fromEntries(
    result.omitted.map((task) => [task.id, task.reason]),
  );
  assert.match(reasons.B, /Не хватает 2 ч/);
  const zero = run(10, [t("A", 1, 5), t("B", 1, 0)]);
  assert.match(
    zero.omitted.find((task) => task.id === "B").reason,
    /Не хватает|Нулевая ценность/,
  );
});

test("markdown checklist", () => {
  const text = markdown(demo);
  assert.match(text, /^# План релиза/);
  assert.match(text, /Авторизация/);
  assert.match(text, /## В релизе \(6\)/);
  assert.match(text, /## Отложено \(2\)/);
  assert.match(text, /- \[ \] A\. Авторизация/);
  assert.ok(!text.includes("<"), "в Markdown не должно быть сырого HTML");
  assert.equal(markdown({ budget: 1, tasks: [] }).includes("Пусто"), true);
});

test("demo is valid and stable", () => {
  assert.deepEqual(parse(JSON.parse(JSON.stringify(demo))), demo);
  const result = solve(demo);
  assert.equal(result.value, 50);
  assert.equal(result.hours, 39);
  assert.equal(result.selected.length, 6);
  assert.ok(result.exact);
});

test("share link round-trip", () => {
  const encoded = encodeShare(demo);
  assert.ok(!/[+/=]/.test(encoded), "base64url без спецсимволов");
  assert.deepEqual(decodeShare(encoded), demo);
  assert.ok(readShare("#p=" + encoded));
  assert.equal(readShare(""), null);
  assert.equal(readShare("#other"), null);

  const tricky = {
    budget: 12,
    tasks: [
      {
        id: "ID-1",
        title: "Ёлка, «кавычки» и 🚀",
        hours: 2,
        value: 3,
        deps: [],
      },
      { id: "ID_2", title: "Зависимая", hours: 3, value: 1, deps: ["ID-1"] },
    ],
  };
  assert.deepEqual(decodeShare(encodeShare(tricky)), parse(tricky));
});

test("broken share links fail clearly", () => {
  for (const bad of ["", "#p=", "#p=@@@@", "#p=bm90LWpzb24", "#p=WzIsMV0"])
    assert.throws(() => decodeShare(bad), /Ссылк/);
  const broken = JSON.parse(
    Buffer.from(
      encodeShare({ budget: 5, tasks: [t("A")] }),
      "base64url",
    ).toString(),
  );
  broken[2][0][2] = 0; // часы = 0 — недопустимо
  const encoded = Buffer.from(JSON.stringify(broken)).toString("base64url");
  assert.throws(() => decodeShare(encoded), /час/);
});
