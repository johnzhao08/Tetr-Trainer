import { useRef, useState } from "react";
import { emptyData, exportBackup, importBackup } from "../core/backup";
import type { CoachHistory } from "../core/coachHistory";
import type { Progress } from "../core/progress";
import { isTrainingEmpty } from "../core/training";
import type { Training } from "../core/training";
import { hasPuzzleData } from "../core/harvest";
import type { PuzzleStore } from "../core/harvest";
import type { Player } from "../core/player";
import { readCoachHistory, readPlayer, readPuzzleStore, writeAll } from "./progressStorage";

type Message = { kind: "ok" | "error"; text: string } | null;

// Export, import and reset for the saved drill history and training data.
export function DataSection({
  progress,
  training,
  onChange,
}: {
  progress: Progress;
  training: Training;
  onChange: (progress: Progress, training: Training) => void;
}) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [confirming, setConfirming] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const count = progress.sessions.length;
  const hasData =
    count > 0 ||
    !isTrainingEmpty(training) ||
    hasPuzzleData(readPuzzleStore()) ||
    readPlayer().rank !== null ||
    readCoachHistory().entries.length > 0;
  const backup = () => exportBackup(progress, training, readPuzzleStore(), readPlayer(), readCoachHistory());

  const apply = (
    next: Progress,
    nextTraining: Training,
    nextPuzzles: PuzzleStore,
    okText: string,
    player?: Player | null,
    coach?: CoachHistory | null,
  ): boolean => {
    // Storage is all-or-nothing; on failure the old data stays in place.
    if (!writeAll(next, nextTraining, nextPuzzles, player ?? undefined, coach ?? undefined)) {
      setMessage({
        kind: "error",
        text: "Browser storage is unavailable or full. Nothing was changed.",
      });
      return false;
    }
    onChange(next, nextTraining);
    setMessage({ kind: "ok", text: okText });
    return true;
  };
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([backup()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "tetr-trainer-backup.json";
    link.click();
    URL.revokeObjectURL(url);
    setMessage({ kind: "ok", text: "Backup downloaded." });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(backup());
      setMessage({ kind: "ok", text: "Backup copied to the clipboard." });
    } catch {
      setMessage({ kind: "error", text: "Copy failed. Use Download instead." });
    }
  };
  const doImport = (source: string) => {
    const result = importBackup(source);
    if (!result) {
      setMessage({
        kind: "error",
        text: "That is not a valid backup, or none of its sessions were valid. Nothing was changed.",
      });
      return;
    }
    const { accepted, skipped, trimmed } = result.progress;
    const ok = apply(
      result.progress.progress,
      result.training ?? training,
      result.puzzles,
      `Imported ${accepted} ${accepted === 1 ? "session" : "sessions"}, replacing your saved progress.` +
        (skipped > 0
          ? ` Skipped ${skipped} invalid or duplicate ${skipped === 1 ? "record" : "records"}.`
          : "") +
        (trimmed > 0
          ? ` Dropped ${trimmed} older ${trimmed === 1 ? "session" : "sessions"} past the storage limit.`
          : ""),
      result.player,
      result.coach,
    );
    if (ok) setText("");
  };
  const onFile = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      doImport(await picked.text());
    } catch {
      setMessage({
        kind: "error",
        text: "Could not read that file. Nothing was changed.",
      });
    } finally {
      if (file.current) file.current.value = "";
    }
  };

  return (
    <section className="data-section" aria-labelledby="data-title">
      <div className="level-heading">
        <h2 id="data-title">Your data</h2>
        <p>
          {count} saved {count === 1 ? "session" : "sessions"}, kept in this
          browser only.
        </p>
      </div>
      <div className="data-actions">
        <button className="button" onClick={download} disabled={!hasData}>
          Download JSON
        </button>
        <button className="button" onClick={copy} disabled={!hasData}>
          Copy to clipboard
        </button>
        <button className="button" onClick={() => file.current?.click()}>
          Import file
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Backup file"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </div>
      <label className="data-paste">
        <span>Or paste an exported backup</span>
        <textarea
          value={text}
          rows={3}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="data-actions">
        <button
          className="button"
          disabled={text.trim() === ""}
          onClick={() => doImport(text)}
        >
          Import pasted data
        </button>
        {confirming ? (
          <>
            <span>Delete all saved progress, training, coach history and your rank?</span>
            <button
              className="button danger"
              onClick={() => {
                setConfirming(false);
                const none = emptyData();
                apply(none.progress, none.training, none.puzzles, "Progress reset.", none.player, none.coach);
              }}
            >
              Yes, reset
            </button>
            <button className="button quiet" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button
            className="button quiet"
            disabled={!hasData}
            onClick={() => setConfirming(true)}
          >
            Reset progress
          </button>
        )}
      </div>
      <p
        className={message?.kind === "error" ? "data-message error" : "data-message"}
        role={message?.kind === "error" ? "alert" : "status"}
      >
        {message?.text}
      </p>
    </section>
  );
}
