import { answerDialog, currentDialog, openDialog, subscribeDialogs } from "../src/ui/dialogStore";

// The web build draws these questions itself, because React Native's Alert does nothing in a browser.
describe("web dialog queue", () => {
  test("a question waits on screen until it is answered, then resolves with the choice", async () => {
    const answer = openDialog({ title: "Delete the Server shift on Fri, Nov 14?", message: "This can’t be undone.", cancel: "Cancel", confirm: "Delete", destructive: true });
    const shown = currentDialog();
    expect(shown?.title).toBe("Delete the Server shift on Fri, Nov 14?");
    expect(shown?.destructive).toBe(true);
    answerDialog(shown!.id, true);
    await expect(answer).resolves.toBe(true);
    expect(currentDialog()).toBeNull();
  });

  test("the safe choice resolves false", async () => {
    const answer = openDialog({ title: "Check this shift", message: "Tip-out is more than your tips.", cancel: "Go back", confirm: "Save it", destructive: false });
    answerDialog(currentDialog()!.id, false);
    await expect(answer).resolves.toBe(false);
  });

  test("questions are shown one at a time, oldest first", async () => {
    const first = openDialog({ title: "First", message: null, cancel: "Cancel", confirm: "OK", destructive: false });
    const second = openDialog({ title: "Second", message: null, cancel: null, confirm: "OK", destructive: false });
    expect(currentDialog()?.title).toBe("First");
    answerDialog(currentDialog()!.id, true);
    expect(currentDialog()?.title).toBe("Second");
    answerDialog(currentDialog()!.id, true);
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(currentDialog()).toBeNull();
  });

  test("the snapshot stays the same object until the queue changes, and listeners hear each change", () => {
    let calls = 0;
    const stop = subscribeDialogs(() => {
      calls += 1;
    });
    void openDialog({ title: "Discard this shift?", message: null, cancel: "Keep editing", confirm: "Discard", destructive: true });
    const a = currentDialog();
    expect(currentDialog()).toBe(a);
    answerDialog(a!.id, false);
    answerDialog(a!.id, false); // a second answer for the same dialog is ignored
    stop();
    expect(calls).toBe(2);
    expect(currentDialog()).toBeNull();
  });
});
