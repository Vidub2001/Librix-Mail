// Tâches (lot TA) : liste sous les agendas, ajout rapide, case pour terminer,
// fenêtre de modification (titre, échéance, priorité, notes, liste).
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { formatDate } from "../general";
import { t } from "../i18n";
import { dueInput, dueState, holdsTasks, sortTasks, taskDue, withDueInput } from "../tasks";
import type { Account, PimCollection, Task } from "../types";
import { ActionButtons } from "./ActionButtons";

interface Props {
  accounts: Account[];
  /** Change quand les agendas ont été relus : la liste est relue aussi. */
  version: number;
  notify: (title: string, body?: string, intent?: "success" | "error" | "info") => void;
}

const PRIORITIES = [
  { value: 0, label: () => t("Aucune") },
  { value: 1, label: () => t("Haute") },
  { value: 5, label: () => t("Normale") },
  { value: 9, label: () => t("Basse") },
];

const emptyTask = (calendar: string): Task => ({
  id: "",
  source: "",
  calendar,
  uid: "",
  summary: "",
  description: "",
  due: { value: "", tzid: "" },
  completed: false,
  completedAt: "",
  priority: 0,
  recurring: false,
});

export function TasksPanel({ accounts, version, notify }: Props) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<PimCollection[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const [editing, setEditing] = useState<Task | null>(null);

  const reload = async () => {
    try {
      const [all, collections] = await Promise.all([api.tasks(), api.pimCollections()]);
      setTasks(all);
      // Agendas des comptes configurés seulement (pas ceux d'un compte retiré).
      const known = new Set(["local", ...accounts.map((a) => a.id)]);
      setLists(collections.filter((c) => holdsTasks(c) && known.has(c.account)));
    } catch (e) {
      notify(t("Tâches"), String(e), "error");
    }
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, accounts]);

  /** Liste par défaut : la première d'un compte, sinon celle de cet ordinateur. */
  const defaultList = lists.find((l) => l.account !== "local")?.url ?? lists[0]?.url ?? "local:calendar";
  const listName = (url: string) => {
    const l = lists.find((x) => x.url === url);
    if (!l) return url;
    // Nom du compte ajouté seulement s'il n'apparaît pas déjà dans celui de l'agenda
    // (mailo : « Calendar - adresse »).
    const account = accounts.find((a) => a.id === l.account);
    const known = [account?.name, account?.email].filter((x): x is string => !!x);
    if (!account || known.some((x) => l.name.toLowerCase().includes(x.toLowerCase()))) return l.name;
    return `${l.name} · ${account.name}`;
  };

  const save = async (task: Task, collection = task.calendar || defaultList) => {
    try {
      const saved = await api.saveTask(task, collection);
      setTasks((all) => [...all.filter((x) => x.id !== task.id && x.id !== saved.id), saved]);
      return true;
    } catch (e) {
      notify(t("Tâche non enregistrée"), String(e), "error");
      return false;
    }
  };

  const remove = async (task: Task) => {
    try {
      await api.pimDelete(task.id);
      setTasks((all) => all.filter((x) => x.id !== task.id));
    } catch (e) {
      notify(t("Tâche non supprimée"), String(e), "error");
    }
  };

  const sorted = useMemo(() => sortTasks(tasks), [tasks]);
  const open = sorted.filter((x) => !x.completed);
  const done = sorted.filter((x) => x.completed);
  const now = Date.now();

  const row = (task: Task) => {
    const state = dueState(task, now);
    const due = taskDue(task);
    return (
      <li key={task.id} className={task.completed ? "task-row done" : "task-row"}>
        <Checkbox
          checked={task.completed}
          aria-label={task.completed ? t("Rouvrir « {name} »", { name: task.summary }) : t("Terminer « {name} »", { name: task.summary })}
          onChange={(_, d) => void save({ ...task, completed: d.checked === true, completedAt: d.checked === true ? task.completedAt : "" })}
        />
        <button type="button" className="task-title" onClick={() => setEditing(task)} title={task.description || undefined}>
          {task.priority >= 1 && task.priority <= 4 && !task.completed && (
            <span className="task-priority" aria-label={t("Priorité haute")}>
              !
            </span>
          )}
          {task.summary || t("(sans titre)")}
          {task.recurring && <Icon name="recurrence" size={16} className="task-repeat" label={t("Tâche répétée")} />}
        </button>
        {due !== null && (
          <span className={`task-due ${state}`} title={state === "overdue" ? t("En retard") : undefined}>
            {state === "overdue" && <Icon name="warning" size={16} label={t("En retard")} />}
            {state === "today" ? t("Aujourd'hui") : formatDate(new Date(due))}
          </span>
        )}
      </li>
    );
  };

  return (
    <section className="tasks-panel" aria-label={t("Tâches")}>
      <div className="tasks-head">
        <span className="cal-group-title">{t("Tâches")}</span>
        {open.length > 0 && <span className="muted">{open.length}</span>}
      </div>
      <form
        className="tasks-add"
        onSubmit={(e) => {
          e.preventDefault();
          const summary = quick.trim();
          if (!summary) return;
          setQuick("");
          void save({ ...emptyTask(defaultList), summary });
        }}
      >
        <Input
          size="small"
          value={quick}
          placeholder={t("Nouvelle tâche")}
          aria-label={t("Nouvelle tâche")}
          contentBefore={<Icon name="add" size={16} />}
          onChange={(_, d) => setQuick(d.value)}
        />
      </form>
      <ul className="tasks-list">{open.map(row)}</ul>
      {done.length > 0 && (
        <>
          <Button size="small" appearance="transparent" onClick={() => setShowDone((s) => !s)}>
            {showDone ? t("Masquer les tâches terminées") : t("Afficher les tâches terminées ({n})", { n: done.length })}
          </Button>
          {showDone && <ul className="tasks-list">{done.map(row)}</ul>}
        </>
      )}
      {editing && (
        <TaskDialog
          task={editing}
          lists={lists}
          listName={listName}
          onClose={() => setEditing(null)}
          onSave={async (task, collection) => {
            if (await save(task, collection)) setEditing(null);
          }}
          onDelete={async (task) => {
            await remove(task);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function TaskDialog({
  task,
  lists,
  listName,
  onClose,
  onSave,
  onDelete,
}: {
  task: Task;
  lists: PimCollection[];
  listName: (url: string) => string;
  onClose: () => void;
  onSave: (task: Task, collection: string) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
}) {
  const [draft, setDraft] = useState(task);
  const [due, setDue] = useState(dueInput(task));
  const [collection, setCollection] = useState(task.calendar || lists[0]?.url || "local:calendar");
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="small-dialog">
        <DialogBody>
          <DialogTitle>{task.id ? t("Modifier la tâche") : t("Nouvelle tâche")}</DialogTitle>
          <DialogContent className="task-form">
            <Field label={t("Titre")}>
              <Input value={draft.summary} autoFocus data-initial-focus="" onChange={(_, d) => setDraft({ ...draft, summary: d.value })} />
            </Field>
            <div className="settings-row">
              <Field label={t("Échéance")}>
                <Input type="date" value={due} onChange={(_, d) => setDue(d.value)} />
              </Field>
              <Field label={t("Priorité")}>
                <Select value={String(draft.priority)} onChange={(_, d) => setDraft({ ...draft, priority: Number(d.value) })}>
                  {PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label()}
                    </option>
                  ))}
                  {!PRIORITIES.some((p) => p.value === draft.priority) && <option value={draft.priority}>{draft.priority}</option>}
                </Select>
              </Field>
            </div>
            <Field label={t("Liste")}>
              <Select value={collection} onChange={(_, d) => setCollection(d.value)}>
                {lists.map((l) => (
                  <option key={l.url} value={l.url}>
                    {listName(l.url)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Notes")}>
              <Textarea value={draft.description} resize="vertical" onChange={(_, d) => setDraft({ ...draft, description: d.value })} />
            </Field>
            <Checkbox
              checked={draft.completed}
              label={t("Terminée")}
              onChange={(_, d) => setDraft({ ...draft, completed: d.checked === true, completedAt: d.checked === true ? draft.completedAt : "" })}
            />
            {task.recurring && <p className="muted small">{t("Tâche répétée : sa répétition est gardée telle quelle.")}</p>}
          </DialogContent>
          <DialogActions>
            {task.id && (
              <Button appearance="subtle" icon={<Icon name="delete" />} disabled={busy} onClick={() => void run(() => onDelete(task))}>
                {t("Supprimer")}
              </Button>
            )}
            <ActionButtons>
              <Button
                appearance="primary"
                disabled={busy || !draft.summary.trim()}
                onClick={() => void run(() => onSave({ ...draft, summary: draft.summary.trim(), due: withDueInput(task, due) }, collection))}
              >
                {t("Enregistrer")}
              </Button>
              <Button disabled={busy} onClick={onClose}>
                {t("Annuler")}
              </Button>
            </ActionButtons>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
