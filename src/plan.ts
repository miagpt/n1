/**
 * Домен ScopeCut: проверка проекта и выбор задач под бюджет.
 * Чистые функции без зависимостей от React, Next или базы данных.
 */

export type Task = {
  id: string;
  title: string;
  hours: number;
  value: number;
  deps: string[];
};

export type Project = { budget: number; tasks: Task[] };

export type OmittedTask = Task & { reason: string };

export type Solution = {
  exact: boolean;
  hours: number;
  value: number;
  selected: Task[];
  omitted: OmittedTask[];
};

/** Пределы формата. Используются и в UI, и в API. */
export const MAX_TASKS = 100;
export const MAX_BYTES = 262_144;
export const MAX_HOURS = 10_000;
export const MAX_VALUE = 10_000;
export const MAX_TITLE = 100;
/** До этого числа задач работает полный перебор. */
export const EXACT_LIMIT = 16;

export const demo: Project = {
  budget: 40,
  tasks: [
    { id: "A", title: "Авторизация", hours: 6, value: 9, deps: [] },
    { id: "B", title: "Профиль пользователя", hours: 5, value: 7, deps: ["A"] },
    { id: "C", title: "Главный экран", hours: 8, value: 10, deps: [] },
    { id: "D", title: "Поиск и фильтры", hours: 6, value: 8, deps: ["C"] },
    { id: "E", title: "Приём платежей", hours: 10, value: 10, deps: ["A"] },
    { id: "F", title: "Email-уведомления", hours: 4, value: 6, deps: ["A"] },
    { id: "G", title: "Панель аналитики", hours: 12, value: 8, deps: ["C"] },
    { id: "H", title: "Тёмная тема", hours: 5, value: 4, deps: [] },
  ],
};

const idPattern = /^[a-zA-Z0-9_-]{1,16}$/;

function isInt(v: unknown, min: number, max = MAX_HOURS): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Проверяет произвольные данные и возвращает нормализованный проект:
 * задачи упорядочены топологически, названия обрезаны, ссылки проверены.
 */
export function parse(raw: unknown): Project {
  if (!isRecord(raw))
    throw new Error("Ожидается объект вида { budget, tasks }");
  const { budget, tasks: list } = raw;
  if (!isInt(budget, 1))
    throw new Error("Бюджет: целое число от 1 до 10 000 ч");
  if (!Array.isArray(list)) throw new Error("Нужен массив tasks");
  if (list.length > MAX_TASKS)
    throw new Error(`Не больше ${MAX_TASKS} задач в проекте`);

  const seen = new Set<string>();
  const tasks = list.map((item, index): Task => {
    if (!isRecord(item))
      throw new Error(`Задача №${index + 1}: ожидается объект`);
    const { id, title, hours, value, deps } = item;
    if (typeof id !== "string" || !idPattern.test(id))
      throw new Error(
        `Задача №${index + 1}: ID — 1–16 латинских букв, цифр, _ или -`,
      );
    if (seen.has(id)) throw new Error(`ID «${id}» повторяется`);
    seen.add(id);
    if (typeof title !== "string" || !title.trim())
      throw new Error(`${id}: нужно название`);
    const clean = title.trim();
    if (clean.length > MAX_TITLE)
      throw new Error(`${id}: название длиннее ${MAX_TITLE} символов`);
    if (!isInt(hours, 1)) throw new Error(`${id}: часы — целое число 1–10 000`);
    if (!isInt(value, 0))
      throw new Error(`${id}: ценность — целое число 0–10 000`);
    if (!Array.isArray(deps)) throw new Error(`${id}: нужен массив deps`);
    if (deps.length > MAX_TASKS - 1)
      throw new Error(`${id}: слишком много зависимостей`);
    if (new Set(deps).size !== deps.length)
      throw new Error(`${id}: зависимости повторяются`);
    for (const dep of deps)
      if (typeof dep !== "string" || !idPattern.test(dep))
        throw new Error(`${id}: некорректный ID в зависимостях`);
    return { id, title: clean, hours, value, deps: deps as string[] };
  });

  const byId = new Map(tasks.map((t) => [t.id, t]));
  const ordered: Task[] = [];
  const state = new Map<string, 1 | 2>();
  const path: string[] = [];

  const visit = (task: Task) => {
    const mark = state.get(task.id);
    if (mark === 2) return;
    if (mark === 1) {
      const from = path.indexOf(task.id);
      throw new Error(
        `Цикл зависимостей: ${[...path.slice(from), task.id].join(" → ")}`,
      );
    }
    state.set(task.id, 1);
    path.push(task.id);
    for (const dep of task.deps) {
      if (dep === task.id)
        throw new Error(`${task.id}: задача не может зависеть от себя`);
      const next = byId.get(dep);
      if (!next) throw new Error(`${task.id}: зависимость «${dep}» не найдена`);
      visit(next);
    }
    path.pop();
    state.set(task.id, 2);
    ordered.push(task);
  };

  for (const task of tasks) visit(task);
  return { budget, tasks: ordered };
}

export function sum(tasks: Task[], key: "hours" | "value") {
  let total = 0;
  for (const task of tasks) total += task[key];
  return total;
}

/** Задача вместе со всеми транзитивными зависимостями. */
function closures(tasks: Task[]) {
  const groups = new Map<string, Set<Task>>();
  for (const task of tasks) {
    const group = new Set<Task>();
    for (const dep of task.deps) for (const t of groups.get(dep)!) group.add(t);
    group.add(task);
    groups.set(task.id, group);
  }
  return groups;
}

function feasible(task: Task, group: Set<Task>, chosen: Set<Task>) {
  for (const t of group) if (t !== task && !chosen.has(t)) return false;
  return true;
}

/** Полный перебор допустимых наборов: максимум ценности, затем минимум часов. */
function search(tasks: Task[], groups: Map<string, Set<Task>>, budget: number) {
  const current = new Set<Task>();
  let chosen = new Set<Task>();
  let hours = 0;
  let value = 0;
  const step = (i: number, h: number, v: number): void => {
    if (i === tasks.length) {
      if (v > value || (v === value && h < hours)) {
        chosen = new Set(current);
        hours = h;
        value = v;
      }
      return;
    }
    const task = tasks[i];
    if (
      h + task.hours <= budget &&
      feasible(task, groups.get(task.id)!, current)
    ) {
      current.add(task);
      step(i + 1, h + task.hours, v + task.value);
      current.delete(task);
    }
    step(i + 1, h, v);
  };
  step(0, 0, 0);
  return { chosen, hours, value };
}

/** Жадная эвристика: максимум добавочных баллов за час вместе с зависимостями. */
function greedy(tasks: Task[], groups: Map<string, Set<Task>>, budget: number) {
  const chosen = new Set<Task>();
  let hours = 0;
  let value = 0;
  for (;;) {
    let best: Task[] = [];
    let bestHours = 1;
    let bestValue = 0;
    for (const group of groups.values()) {
      const add = [...group].filter((t) => !chosen.has(t));
      if (!add.length) continue;
      const h = sum(add, "hours");
      const v = sum(add, "value");
      if (h === 0) continue;
      if (hours + h <= budget && v * bestHours > bestValue * h) {
        best = add;
        bestHours = h;
        bestValue = v;
      }
    }
    if (!best.length) break;
    for (const task of best) chosen.add(task);
    hours += bestHours;
    value += bestValue;
  }
  return { chosen, hours, value };
}

/**
 * Подбирает релиз под бюджет. До EXACT_LIMIT задач — точный оптимум,
 * дальше — жадная эвристика; в обоих случаях учитываются зависимости.
 */
export function solve(input: Project): Solution {
  const { budget, tasks } = parse(input);
  const exact = tasks.length <= EXACT_LIMIT;
  const groups = closures(tasks);
  const { chosen, hours, value } = exact
    ? search(tasks, groups, budget)
    : greedy(tasks, groups, budget);

  const slack = budget - hours;
  const omitted: OmittedTask[] = tasks
    .filter((t) => !chosen.has(t))
    .map((task) => {
      const missing = [...groups.get(task.id)!].filter((t) => !chosen.has(t));
      const need = sum(missing, "hours");
      let reason: string;
      if (need > slack) {
        reason = `Не хватает ${need - slack} ч с учётом связей`;
      } else if (task.value === 0) {
        reason = "Нулевая ценность: время не тратим";
      } else {
        reason = `Не входит в лучший набор при ${budget} ч`;
      }
      return { ...task, reason };
    });

  return {
    exact,
    hours,
    value,
    selected: tasks.filter((t) => chosen.has(t)),
    omitted,
  };
}

/** Чек-лист релиза для Markdown-экспорта. */
export function markdown(project: Project): string {
  const result = solve(project);
  const safe = (text: string) => text.replace(/[^\p{L}\p{N} .,–—:()!?]/gu, " ");
  const line = (task: Task, extra = "") =>
    `${task.id}. ${safe(task.title)} — ${task.hours} ч, ${task.value} б.` +
    (task.deps.length ? ` После: ${task.deps.join(", ")}.` : "") +
    extra;

  const rows = [
    "# План релиза",
    `Бюджет ${project.budget} ч · занято ${result.hours} ч · ценность ${result.value} б. · ${
      result.exact ? "точный расчёт" : "приближённый расчёт"
    }`,
    "",
    `## В релизе (${result.selected.length})`,
    ...(result.selected.length
      ? result.selected.map((t) => "- [ ] " + line(t))
      : ["- Пусто: увеличьте бюджет или добавьте задачи"]),
    "",
    `## Отложено (${result.omitted.length})`,
    ...(result.omitted.length
      ? result.omitted.map((t) => "- " + line(t, ` Причина: ${t.reason}.`))
      : ["- Нет отложенных задач"]),
    "",
  ];
  return rows.join("\n");
}
