/**
 * A small queue of yes/no questions and notices.
 *
 * React Native's Alert.alert does nothing in a browser, so on the web build every
 * "Delete this shift?" or "Save it anyway?" question used to vanish and the action
 * never ran. The web build now puts questions here and DialogHost draws them.
 * This file has no React Native imports, so the queue is tested in Node.
 */
export type DialogRequest = {
  id: number;
  title: string;
  message: string | null;
  /** The safe choice ("Cancel", "Go back"). Null for a notice that only has OK. */
  cancel: string | null;
  /** The action ("Delete", "Save it", "OK"). */
  confirm: string;
  destructive: boolean;
};

type Pending = DialogRequest & { resolve: (accepted: boolean) => void };

let nextId = 1;
let queue: Pending[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

/** Queues a dialog. Resolves true when the action is chosen, false for the safe choice. */
export function openDialog(input: Omit<DialogRequest, "id">): Promise<boolean> {
  return new Promise((resolve) => {
    queue = [...queue, { ...input, id: nextId++, resolve }];
    emit();
  });
}

/** Answers one dialog and shows the next one, if any. Unknown ids are ignored. */
export function answerDialog(id: number, accepted: boolean): void {
  const found = queue.find((item) => item.id === id);
  if (!found) return;
  queue = queue.filter((item) => item.id !== id);
  emit();
  found.resolve(accepted);
}

/** The dialog on screen now. The same object comes back until the queue changes. */
export function currentDialog(): DialogRequest | null {
  return queue[0] ?? null;
}

export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
