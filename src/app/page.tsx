"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Box,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Cloud,
  CloudCheck,
  CloudOff,
  Copy,
  CreditCard,
  Download,
  Ellipsis,
  ExternalLink,
  FileUp,
  FlaskConical,
  FolderOpen,
  Gem,
  GitCompareArrows,
  Layers3,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  Mail,
  Moon,
  Pencil,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import {
  MAX_BYTES,
  MAX_TASKS,
  demo,
  markdown,
  parse,
  solve,
  sum,
  type Project,
  type Task,
} from "@/plan";
import { readShare, shareUrl } from "@/share";
import { repoUrl, staticBuild } from "@/lib/base";
import { clearDraft, readDraft, writeDraft } from "@/lib/draft";
import { RemoteError, deletePlan, loadPlan, savePlan } from "@/lib/remote";
import { BudgetSlider } from "@/components/budget-slider";
import { Modal } from "@/components/modal";
import { ServiceWorker } from "@/components/service-worker";
import { TaskForm } from "@/components/task-form";

const colors = [
  "#5065ee",
  "#9680eb",
  "#21b7ac",
  "#f7ae49",
  "#659ce9",
  "#eb819f",
  "#8392a7",
  "#6870bb",
];
const icons = [
  LockKeyhole,
  UserRound,
  LayoutDashboard,
  Search,
  CreditCard,
  Mail,
  ChartNoAxesCombined,
  Moon,
];

type Notice = { text: string; tone?: "ok" | "error" };
type ModalName =
  | null
  | "help"
  | "project"
  | "export"
  | "share"
  | "import"
  | "compare"
  | "new"
  | "edit"
  | "wipe";

const empty: Project = { budget: 40, tasks: [] };

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Неизвестная ошибка";

const same = (a: Project, b: Project) =>
  JSON.stringify(a) === JSON.stringify(b);

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

/** Процент с запятой — без Intl, чтобы сервер и браузер совпадали. */
const percent = (part: number, total: number) =>
  (Math.round((1000 * part) / total) / 10).toString().replace(".", ",");

export default function Page() {
  const [project, setProject] = useState<Project>(demo);
  const [ready, setReady] = useState(false);
  const [draftOk, setDraftOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serverDown, setServerDown] = useState(!staticBuild);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [undo, setUndo] = useState<Project | null>(null);
  const [modal, setModal] = useState<ModalName>(null);
  const [formError, setFormError] = useState("");
  const [alt, setAlt] = useState(48);
  const [tab, setTab] = useState<"plan" | "later">("plan");
  const [jsonText, setJsonText] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);
  const [savedData, setSavedData] = useState("");
  const shareInput = useRef<HTMLInputElement>(null);

  const result = useMemo(() => solve(project), [project]);
  const alternative = useMemo(
    () => solve({ ...project, budget: alt }),
    [project, alt],
  );
  const hoursTotal = useMemo(
    () => sum(project.tasks, "hours"),
    [project.tasks],
  );
  const maxBudget = Math.max(80, Math.min(10_000, hoursTotal), project.budget);
  const data = JSON.stringify(project);
  const synced = savedData === data;
  const chosen = useMemo(
    () => new Set(result.selected.map((task) => task.id)),
    [result],
  );
  const suggested = useMemo(() => {
    const used = new Set(project.tasks.map((task) => task.id));
    for (let i = 0; i < 26; i++) {
      const id = String.fromCharCode(65 + i);
      if (!used.has(id)) return id;
    }
    for (let i = 1; i <= MAX_TASKS; i++) if (!used.has("T" + i)) return "T" + i;
    return "Z";
  }, [project.tasks]);
  const shareLink = useMemo(
    () =>
      typeof window === "undefined" ? "" : shareUrl(window.location, project),
    [project],
  );

  // Загрузка: ссылка → черновик → сервер. Ошибки не мешают работать локально.
  useEffect(() => {
    let alive = true;
    let shared: Project | null = null;
    let sharedError = "";
    try {
      shared = readShare(window.location.hash);
    } catch (error) {
      sharedError = message(error);
    }
    const draft = readDraft();
    const initial = shared ?? draft;
    /* Браузерное хранилище и хеш ссылки доступны только после монтирования:
       читать их в useState нельзя из-за рассинхрона с серверным рендером. */
    /* eslint-disable react-hooks/set-state-in-effect */
    if (initial) setProject(initial);
    setReady(true);
    if (shared) {
      history.replaceState(null, "", window.location.pathname);
      setNotice({ text: "Открыт план по ссылке.", tone: "ok" });
    } else if (sharedError) {
      history.replaceState(null, "", window.location.pathname);
      setNotice({ text: sharedError, tone: "error" });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    if (staticBuild) return () => void (alive = false);
    loadPlan()
      .then((server) => {
        if (!alive) return;
        setServerDown(false);
        if (!server) return;
        setSavedData(JSON.stringify(server));
        if (!initial) {
          setProject(server);
          setNotice({ text: "Загружен план с сервера.", tone: "ok" });
        }
      })
      .catch(() => {
        if (alive) setServerDown(true);
      });
    return () => void (alive = false);
  }, []);

  // Черновик пишется после гидратации, чтобы не перетереть ссылку/сервер.
  useEffect(() => {
    if (!ready) return;
    const writable = writeDraft(project);
    // Флаг доступности localStorage нужен для подсказки, а не для рендера данных.
    queueMicrotask(() => setDraftOk(writable));
  }, [project, ready]);

  function closeModal() {
    setModal(null);
    setFormError("");
  }

  function openModal(name: Exclude<ModalName, null>) {
    setFormError("");
    if (name === "compare") setAlt(Math.min(10_000, project.budget + 8));
    if (name === "new") setEditing(null);
    setModal(name);
  }

  /** Проверяет и применяет проект. true — изменения приняты. */
  function apply(
    next: Project,
    options: { remember?: boolean; text?: string } = {},
  ) {
    let parsed: Project;
    try {
      parsed = parse(next);
    } catch (error) {
      setFormError(message(error));
      return false;
    }
    if (options.remember !== false) setUndo(project);
    setProject(parsed);
    setFormError("");
    setModal(null);
    setTab("plan");
    setNotice(options.text ? { text: options.text, tone: "ok" } : null);
    return true;
  }

  function undoLast() {
    if (!undo) return;
    setProject(undo);
    setUndo(null);
    setNotice({ text: "Изменение отменено.", tone: "ok" });
  }

  function dismiss() {
    setNotice(null);
    setUndo(null);
  }

  function downloadJson() {
    download(
      "ScopeCut.json",
      JSON.stringify(project, null, 2),
      "application/json",
    );
  }

  function downloadMarkdown() {
    download("ScopeCut.md", markdown(project), "text/markdown;charset=utf-8");
  }

  async function copyShare() {
    const text = shareInput.current?.value ?? shareLink;
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ text: "Ссылка скопирована.", tone: "ok" });
    } catch {
      shareInput.current?.select();
      setNotice({ text: "Скопируйте ссылку: она выделена.", tone: "error" });
    }
  }

  async function save() {
    if (staticBuild) {
      openModal("share");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await savePlan(project);
      setSavedData(data);
      setServerDown(false);
      setNotice({
        text: "План сохранён на сервере для этого браузера.",
        tone: "ok",
      });
    } catch (error) {
      if (error instanceof RemoteError && error.status === 0)
        setServerDown(true);
      setNotice({
        text:
          error instanceof RemoteError && error.status === 0
            ? "Сервер не отвечает. План остался в браузере."
            : "Не удалось сохранить: " + message(error),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function openFromServer() {
    if (busy) return;
    setBusy(true);
    try {
      const server = await loadPlan();
      setServerDown(false);
      if (!server) {
        setNotice({ text: "На сервере пока нет плана.", tone: "error" });
      } else {
        setSavedData(JSON.stringify(server));
        apply(server, { text: "План открыт с сервера." });
      }
    } catch (error) {
      setServerDown(true);
      setNotice({
        text: "Не удалось открыть: " + message(error),
        tone: "error",
      });
    } finally {
      setBusy(false);
      closeModal();
    }
  }

  async function wipe() {
    clearDraft();
    if (!staticBuild) {
      setBusy(true);
      try {
        await deletePlan();
      } catch (error) {
        setNotice({
          text: "Локально удалено, сервер недоступен: " + message(error),
          tone: "error",
        });
        setProject(empty);
        setSavedData("");
        setModal(null);
        setBusy(false);
        return;
      } finally {
        setBusy(false);
      }
    }
    setProject(empty);
    setSavedData("");
    setServerDown(staticBuild);
    setUndo(null);
    setModal(null);
    setNotice({ text: "Данные удалены.", tone: "ok" });
  }

  // Ctrl/Cmd+S — сохранить (или поделиться), Ctrl/Cmd+Z — отменить изменение.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, [contenteditable]");
      if (key === "s") {
        event.preventDefault();
        void save();
      } else if (key === "z" && undo && !typing) {
        event.preventDefault();
        undoLast();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tasks = tab === "plan" ? result.selected : result.omitted;

  return (
    <>
      <a className="skip" href="#main">
        К содержанию
      </a>
      <header>
        <div className="wrap row head">
          <strong className="brand row">
            <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <path d="M2 12L20 2L34 9L16 19Z" fill="#4059f6" />
              <path
                d="M2 18L9 14.3L16 18L27 12L34 15.5L16 26Z"
                fill="#788afd"
              />
              <path d="M2 25L9 21L16 25L27 19L34 23L16 33Z" fill="#4059f6" />
            </svg>
            ScopeCut
          </strong>
          <span className="tagline">Планировщик релиза</span>
          <div className="grow" />
          {staticBuild && (
            <span
              className="chip"
              title="Демо-версия: данные хранятся только в этом браузере"
            >
              <CloudOff />
              Демо
            </span>
          )}
          <button
            type="button"
            className="ghost help"
            aria-label="Как это работает"
            onClick={() => openModal("help")}
          >
            <CircleHelp />
            <span>Как это работает</span>
          </button>
          {staticBuild ? (
            <button
              type="button"
              className="primary"
              onClick={() => openModal("share")}
            >
              <Share2 />
              Поделиться
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={busy || !ready}
              onClick={() => void save()}
            >
              {synced ? <CloudCheck /> : <Cloud />}
              {busy ? "Подождите…" : synced ? "Сохранено" : "Сохранить"}
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label="Управление проектом"
            onClick={() => openModal("project")}
          >
            <Ellipsis />
          </button>
        </div>
      </header>

      <main className="wrap" id="main">
        <div className="row heading">
          <h1>План релиза</h1>
          {same(project, demo) && (
            <span className="chip demo" title="Показан демонстрационный проект">
              <FlaskConical />
              Демо
            </span>
          )}
          <div className="grow" />
          <button
            type="button"
            onClick={() => {
              setJsonText("");
              openModal("import");
            }}
          >
            <FileUp />
            Импорт
          </button>
          <button type="button" onClick={() => openModal("export")}>
            <Download />
            Экспорт
            <ChevronDown size={14} />
          </button>
        </div>

        <div className="notices" aria-live="polite">
          {notice && (
            <div role="status" className={"notice " + (notice.tone ?? "")}>
              <span>{notice.text}</span>
              <div className="grow" />
              {undo && (
                <button type="button" className="undo" onClick={undoLast}>
                  <Undo2 />
                  Отменить
                </button>
              )}
              <button
                type="button"
                className="icon"
                aria-label="Закрыть сообщение"
                onClick={dismiss}
              >
                <X />
              </button>
            </div>
          )}
          {!draftOk && (
            <div role="status" className="notice error">
              <span>
                Черновик не сохраняется: браузер блокирует локальное хранилище.
                Экспортируйте JSON.
              </span>
            </div>
          )}
        </div>

        <section className="summary">
          <div className="limit">
            <h3>
              <SlidersHorizontal />
              Бюджет времени
            </h3>
            <BudgetSlider
              value={project.budget}
              max={maxBudget}
              set={(budget) =>
                apply({ ...project, budget }, { remember: false })
              }
            />
          </div>
          <div className="stats">
            <div className="metrics">
              <div>
                <h3>
                  <Clock3 />
                  Время
                </h3>
                <strong>
                  {result.hours} <small>/ {project.budget} ч</small>
                </strong>
              </div>
              <div>
                <h3>
                  <Layers3 />В релизе
                </h3>
                <strong>
                  {result.selected.length}{" "}
                  <small>из {project.tasks.length}</small>
                </strong>
              </div>
              <div>
                <h3>
                  <Gem />
                  Ценность
                </h3>
                <strong>
                  {result.value} <small>балл.</small>
                </strong>
              </div>
            </div>
            <div className="bar" aria-hidden="true">
              {result.selected.map((task) => (
                <span
                  key={task.id}
                  title={`${task.title}: ${task.hours} ч`}
                  style={{
                    width: `${(100 * task.hours) / project.budget}%`,
                    background:
                      colors[
                        project.tasks.findIndex((x) => x.id === task.id) %
                          colors.length
                      ],
                  }}
                />
              ))}
            </div>
            <div className="row caption">
              <span>Занято {percent(result.hours, project.budget)}%</span>
              <span>
                Свободно {project.budget - result.hours} ч · всего в бэклоге{" "}
                {hoursTotal} ч
              </span>
            </div>
          </div>
        </section>

        <div className="columns">
          <section>
            <div className="row sectionhead">
              <h2>Бэклог</h2>
              <b className="count">{project.tasks.length}</b>
              <div className="grow" />
              <button
                type="button"
                className="blue add"
                disabled={project.tasks.length >= MAX_TASKS}
                title={
                  project.tasks.length >= MAX_TASKS
                    ? `Достигнут предел ${MAX_TASKS} задач`
                    : "Добавить задачу"
                }
                onClick={() => openModal("new")}
              >
                <Plus />
                Добавить задачу
              </button>
            </div>
            <div className="grid labels" aria-hidden="true">
              <span>Задача</span>
              <span>Часы</span>
              <span>Ценность</span>
              <span>Зависит от</span>
            </div>
            {project.tasks.map((task, index) => {
              const Icon = icons[index] ?? Box;
              return (
                <button
                  type="button"
                  className={"grid task" + (chosen.has(task.id) ? " in" : "")}
                  key={task.id}
                  onClick={() => {
                    setEditing(task);
                    openModal("edit");
                  }}
                  aria-label={`Изменить задачу ${task.title}`}
                >
                  <span className="row">
                    <i
                      aria-hidden="true"
                      style={{
                        background: colors[index % colors.length] + "19",
                        color: colors[index % colors.length],
                      }}
                    >
                      <Icon />
                    </i>
                    <span>
                      {task.title}
                      <small>
                        {task.id}
                        {chosen.has(task.id) ? " · в релизе" : ""}
                      </small>
                    </span>
                  </span>
                  <span>{task.hours} ч</span>
                  <span>
                    <Gem aria-hidden="true" />
                    {task.value}
                  </span>
                  <span>
                    {task.deps.length ? (
                      <>
                        <Link2 aria-hidden="true" />
                        {task.deps.slice(0, 2).join(", ")}
                        {task.deps.length > 2 ? "…" : ""}
                      </>
                    ) : (
                      "—"
                    )}
                  </span>
                  <Pencil aria-hidden="true" />
                </button>
              );
            })}
            {!project.tasks.length && (
              <div className="empty">
                <p>Бэклог пуст. Добавьте задачу или начните с примера.</p>
                <div className="row">
                  <button type="button" onClick={() => openModal("new")}>
                    <Plus />
                    Добавить задачу
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() =>
                      apply(demo, { text: "Загружен демонстрационный проект." })
                    }
                  >
                    <FlaskConical />
                    Загрузить демо
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              className="ghost wide"
              onClick={() => openModal("project")}
            >
              <FolderOpen />
              Проект ·{" "}
              {synced
                ? "на сервере"
                : draftOk
                  ? "локальный черновик"
                  : "не сохранён"}
            </button>
          </section>

          <section className="plan">
            <div className="row sectionhead">
              <h2>Порядок работ</h2>
              <div className="grow" />
              <span
                className="badge"
                title={
                  result.exact
                    ? "Полный перебор всех допустимых наборов: решение оптимально"
                    : `Задач больше ${16}: используется жадная эвристика`
                }
              >
                <Check />
                {result.exact ? "Точный расчёт" : "Приближённо"}
              </span>
            </div>
            <div className="tabs">
              <button
                type="button"
                aria-pressed={tab === "plan"}
                onClick={() => setTab("plan")}
              >
                В релизе <b>{result.selected.length}</b>
              </button>
              <button
                type="button"
                aria-pressed={tab === "later"}
                onClick={() => setTab("later")}
              >
                Отложено <b>{result.omitted.length}</b>
              </button>
            </div>
            <ol className="steps">
              {tasks.map((task, index) => (
                <li className="step row" key={task.id}>
                  <b>{tab === "plan" ? index + 1 : "–"}</b>
                  <div>
                    {task.title}
                    {"reason" in task && <small>{String(task.reason)}</small>}
                  </div>
                  <span>{task.hours} ч</span>
                </li>
              ))}
            </ol>
            {!tasks.length && (
              <p className="placeholder">
                {tab === "later"
                  ? "Отложенных задач нет — весь бэклог помещается в бюджет."
                  : "Нет задач для релиза. Добавьте задачи или увеличьте бюджет."}
              </p>
            )}
            <button
              type="button"
              className="compare"
              onClick={() => openModal("compare")}
            >
              <GitCompareArrows />
              Сравнить сценарии
              <ArrowRight />
            </button>
          </section>
        </div>
      </main>

      <footer className="wrap foot">
        <span>ScopeCut · планировщик релиза</span>
        <span aria-hidden="true">·</span>
        <a href={repoUrl} target="_blank" rel="noreferrer noopener">
          Исходники <ExternalLink size={13} aria-hidden="true" />
        </a>
        <span aria-hidden="true">·</span>
        <span>
          {staticBuild
            ? "Демо: данные не покидают браузер"
            : "Черновик в браузере, снимок на сервере"}
        </span>
      </footer>

      {modal === "help" && (
        <Modal title="Как это работает" onClose={closeModal}>
          <p>
            Нажмите на задачу, чтобы задать часы, баллы пользы и обязательные
            зависимости. Меняйте бюджет: цветные отрезки показывают часы
            выбранных задач, а отложенные задачи объясняют, сколько часов не
            хватает.
          </p>
          <p>
            До {16} задач перебираем все допустимые наборы и максимизируем сумму
            баллов, при равной ценности экономим часы. До {MAX_TASKS} — жадно
            выбираем лучшие баллы за час вместе с недостающими зависимостями.
            Общие задачи считаются один раз.
          </p>
          <p>
            {staticBuild
              ? "Это демонстрационная сборка: данные хранятся только в localStorage этого браузера. Экспортируйте JSON или поделитесь ссылкой — она содержит весь план."
              : "Черновик хранится локально, «Сохранить» заменяет серверный снимок этого браузера. Через меню ••• можно открыть снимок или удалить данные."}
          </p>
        </Modal>
      )}

      {modal === "project" && (
        <Modal title="Проект" onClose={closeModal}>
          <p>
            {staticBuild
              ? "Демо-версия работает без сервера: черновик хранится в localStorage, серверного снимка нет."
              : "Черновик сохраняется в браузере автоматически, на сервере — один снимок по cookie этого браузера. Открытие с сервера заменит черновик."}
          </p>
          {serverDown && !staticBuild && (
            <p className="hint">
              Серверное хранилище сейчас недоступно — работайте локально и
              сохраните JSON.
            </p>
          )}
          {!staticBuild && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void openFromServer()}
            >
              <Cloud />
              Открыть с сервера
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              apply(demo, { text: "Загружен демонстрационный проект." })
            }
          >
            <FlaskConical />
            Загрузить пример
          </button>
          <button
            type="button"
            onClick={() =>
              apply({ ...project, tasks: [] }, { text: "Бэклог очищен." })
            }
          >
            <Trash2 />
            Очистить бэклог
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => openModal("wipe")}
          >
            Удалить все данные
          </button>
        </Modal>
      )}

      {modal === "wipe" && (
        <Modal title="Удалить все данные?" onClose={closeModal}>
          <p>
            {staticBuild
              ? "Черновик будет удалён из этого браузера. Действие нельзя отменить после перезагрузки."
              : "Будут удалены черновик в браузере и серверный снимок этого браузера."}
          </p>
          <div className="row">
            <button type="button" className="grow" onClick={closeModal}>
              Отмена
            </button>
            <button
              type="button"
              className="danger grow"
              disabled={busy}
              onClick={() => void wipe()}
            >
              <Trash2 />
              Удалить
            </button>
          </div>
        </Modal>
      )}

      {modal === "export" && (
        <Modal title="Экспорт" onClose={closeModal}>
          <button type="button" onClick={downloadJson}>
            <Download />
            JSON · весь проект
          </button>
          <button type="button" onClick={downloadMarkdown}>
            <Download />
            Markdown · чек-лист релиза
          </button>
          <button type="button" onClick={() => openModal("share")}>
            <Share2 />
            Ссылка на план
          </button>
          <p className="hint">
            JSON можно импортировать обратно; Markdown — только для чтения.
          </p>
        </Modal>
      )}

      {modal === "share" && (
        <Modal title="Поделиться планом" onClose={closeModal}>
          <p>
            Ссылка содержит весь проект: получателю не нужен сервер, а ваши
            данные остаются в адресе.
          </p>
          <input
            ref={shareInput}
            readOnly
            aria-label="Ссылка на план"
            className="share-input"
            value={shareLink}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button
            type="button"
            className="primary"
            onClick={() => void copyShare()}
          >
            <Copy />
            Скопировать ссылку
          </button>
          <p className="hint">
            Длина ссылки {shareLink.length} символов — ограничение браузеров
            около 8000.
          </p>
        </Modal>
      )}

      {modal === "import" && (
        <Modal title="Импорт JSON" onClose={closeModal}>
          <p>
            Заменит текущий черновик. До {MAX_TASKS} задач, 256 КиБ. Формат —
            как в экспорте JSON.
          </p>
          <input
            type="file"
            aria-label="Файл JSON"
            accept=".json,application/json"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > MAX_BYTES) {
                setFormError("Файл больше 256 КиБ");
                setJsonText("");
                return;
              }
              setJsonText(await file.text());
              setFormError("");
            }}
          />
          <textarea
            aria-label="JSON"
            spellCheck={false}
            placeholder='{"budget":40,"tasks":[{"id":"A","title":"Задача","hours":2,"value":3,"deps":[]}]}'
            value={jsonText}
            onChange={(event) => setJsonText(event.target.value)}
          />
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (new Blob([jsonText]).size > MAX_BYTES)
                return setFormError("Файл больше 256 КиБ");
              let raw: unknown;
              try {
                raw = JSON.parse(jsonText);
              } catch {
                return setFormError(
                  "JSON не разбирается: проверьте скобки и кавычки",
                );
              }
              if (
                apply(raw as Project, { text: "План импортирован." }) === false
              )
                return;
              setJsonText("");
            }}
          >
            <FileUp />
            Загрузить JSON
          </button>
          {formError && (
            <strong role="alert" className="alert">
              {formError}
            </strong>
          )}
        </Modal>
      )}

      {modal === "compare" && (
        <Modal title="Сравнить сценарии" onClose={closeModal}>
          <p>
            Альтернативный бюджет ·{" "}
            {alternative.exact ? "точный расчёт" : "приближённо"}
          </p>
          <BudgetSlider
            value={alt}
            max={Math.max(maxBudget, alt)}
            set={setAlt}
            label="Альтернативный бюджет"
          />
          <strong className="delta">
            {project.budget} → {alt} ч · {result.value} → {alternative.value}{" "}
            баллов ({alternative.value - result.value > 0 ? "+" : ""}
            {alternative.value - result.value})
          </strong>
          <p>
            Добавятся:{" "}
            {alternative.selected
              .filter((task) => !chosen.has(task.id))
              .map((task) => task.title)
              .join(", ") || "—"}
          </p>
          <p>
            Уйдут:{" "}
            {alternative.omitted
              .filter((task) => chosen.has(task.id))
              .map((task) => task.title)
              .join(", ") || "—"}
          </p>
          <button
            type="button"
            className="primary"
            onClick={() =>
              apply(
                { ...project, budget: alt },
                { text: `Бюджет изменён на ${alt} ч.` },
              )
            }
          >
            Применить {alt} ч
          </button>
        </Modal>
      )}

      {(modal === "new" || modal === "edit") && (
        <Modal
          title={modal === "edit" ? "Изменить задачу" : "Новая задача"}
          onClose={closeModal}
        >
          <TaskForm
            project={project}
            editing={modal === "edit" ? editing : null}
            suggested={suggested}
            error={formError}
            onSubmit={(task) => {
              const exists = project.tasks.some((x) => x.id === task.id);
              if (!editing && exists)
                return setFormError(`ID «${task.id}» уже занят`);
              const next = editing
                ? project.tasks.map((x) => (x.id === editing.id ? task : x))
                : [...project.tasks, task];
              if (
                apply(
                  { ...project, tasks: next },
                  { text: "Задача сохранена." },
                )
              )
                setEditing(null);
            }}
            onDelete={(task) => {
              apply(
                {
                  ...project,
                  tasks: project.tasks.filter((x) => x.id !== task.id),
                },
                { text: `Задача «${task.title}» удалена.` },
              );
            }}
          />
        </Modal>
      )}

      <ServiceWorker />
    </>
  );
}
