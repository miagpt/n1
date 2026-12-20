"use client";

import { ListChecks, Trash2 } from "lucide-react";
import {
  MAX_HOURS,
  MAX_TITLE,
  MAX_VALUE,
  type Project,
  type Task,
} from "@/plan";

type Props = {
  project: Project;
  editing: Task | null;
  suggested: string;
  error: string;
  onSubmit: (task: Task) => void;
  onDelete: (task: Task) => void;
};

/** true, если from (транзитивно) зависит от target — такой выбор даст цикл. */
function dependsOn(tasks: Task[], from: string, target: string) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of byId.get(id)?.deps ?? []) stack.push(dep);
  }
  return false;
}

export function TaskForm({
  project,
  editing,
  suggested,
  error,
  onSubmit,
  onDelete,
}: Props) {
  const others = project.tasks.filter((task) => task.id !== editing?.id);
  const dependents = editing
    ? project.tasks.filter((task) => task.deps.includes(editing.id))
    : [];

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onSubmit({
          id: String(data.get("id") ?? "").trim(),
          title: String(data.get("title") ?? ""),
          hours: Number(data.get("hours")),
          value: Number(data.get("value")),
          deps: data.getAll("deps").map(String),
        });
      }}
    >
      <label>
        Название
        <input
          required
          autoFocus
          maxLength={MAX_TITLE}
          name="title"
          placeholder="Например, Онбординг"
          defaultValue={editing?.title}
        />
      </label>
      <div className="row fields">
        <label>
          ID
          <input
            required
            maxLength={16}
            name="id"
            pattern="[a-zA-Z0-9_\-]{1,16}"
            title="1–16 латинских букв, цифр, _ или -"
            readOnly={!!editing}
            defaultValue={editing?.id || suggested}
          />
        </label>
        <label>
          Часы
          <input
            type="number"
            required
            min={1}
            max={MAX_HOURS}
            step={1}
            name="hours"
            defaultValue={editing?.hours ?? 1}
          />
        </label>
        <label>
          Ценность
          <input
            type="number"
            required
            min={0}
            max={MAX_VALUE}
            step={1}
            name="value"
            defaultValue={editing?.value ?? 1}
          />
        </label>
      </div>
      <fieldset>
        <legend>Зависит от {others.length ? `(${others.length})` : ""}</legend>
        {others.length ? (
          others.map((task) => {
            const cycle = editing
              ? dependsOn(project.tasks, task.id, editing.id)
              : false;
            return (
              <label key={task.id} className={cycle ? "disabled" : undefined}>
                <input
                  type="checkbox"
                  name="deps"
                  value={task.id}
                  disabled={cycle}
                  defaultChecked={editing?.deps.includes(task.id)}
                />{" "}
                {task.id} · {task.title}
                {cycle && <small> — цикл, нельзя</small>}
              </label>
            );
          })
        ) : (
          <p className="hint">Пока нет других задач.</p>
        )}
      </fieldset>
      <div className="row actions">
        {editing && (
          <button
            className="danger"
            type="button"
            disabled={dependents.length > 0}
            title={
              dependents.length
                ? `Сначала снимите зависимость: ${dependents
                    .map((t) => t.id)
                    .join(", ")}`
                : "Удалить задачу"
            }
            onClick={() => onDelete(editing)}
          >
            <Trash2 />
            Удалить
          </button>
        )}
        <button className="primary grow">
          <ListChecks />
          {editing ? "Применить" : "Добавить"}
        </button>
      </div>
      {dependents.length > 0 && (
        <p className="hint">
          Удаление недоступно: от задачи зависят{" "}
          {dependents.map((t) => t.id).join(", ")}.
        </p>
      )}
      {error && (
        <strong role="alert" className="alert">
          {error}
        </strong>
      )}
    </form>
  );
}
