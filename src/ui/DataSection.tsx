import { useRef, useState } from "react";
import { emptyData, exportBackup, importBackup } from "../core/backup";
import { isTrainingEmpty } from "../core/training";
import { hasPuzzleData } from "../core/harvest";
import { More } from "./More";
import { readCoachHistory, readMoments, readPlayer, readProgress, readPuzzleStore, readTraining, writeAll } from "./progressStorage";

type Message = { kind: "ok" | "error"; text: string } | null;

/** Backup and reset of everything saved. It stands in the form of the settings, so no button may send that. */
export function DataSection({ onChange }: {
  /** After a reset or an import. */
  onChange: () => void;
}) {
  const [{ progress, training }, setData] = useState(() => ({ progress: readProgress(), training: readTraining() }));
  const [text, setText] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [confirming, setConfirming] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const count = progress.sessions.length;
  const history = readCoachHistory();
  const hasData =
    count > 0 ||
    !isTrainingEmpty(training) ||
    hasPuzzleData(readPuzzleStore()) ||
    readPlayer().rank !== null ||
    history.entries.length > 0 ||
    !!history.notMine ||
    readMoments().length > 0;
  const backup = () =>
    exportBackup(progress, training, readPuzzleStore(), readPlayer(), readCoachHistory(), readMoments());

  const apply = (data: Parameters<typeof writeAll>[0], okText: string): boolean => {
    // Storage is all-or-nothing; on failure the old data stays in place.
    if (!writeAll(data)) {
      setMessage({
        kind: "error",
        text: "Browser storage is unavailable or full. Nothing was changed.",
      });
      return false;
    }
    setData(data);
    onChange();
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
      setMessage({ kind: "error", text: "Copy failed. Download a backup instead." });
    }
  };
  const doImport = (source: string) => {
    const result = importBackup(source);
    if (!result) {
      setMessage({
        kind: "error",
        text: "That is not a valid backup, or none of its runs were valid. Nothing was changed.",
      });
      return;
    }
    const { accepted, skipped, trimmed } = result.progress;
    const ok = apply(
      {
        progress: result.progress.progress, training: result.training ?? training, puzzles: result.puzzles,
        player: result.player ?? undefined, coach: result.coach ?? undefined, moments: result.moments ?? undefined,
      },
      `Loaded ${accepted} ${accepted === 1 ? "run" : "runs"}, in place of what was saved.` +
        (skipped > 0
          ? ` Skipped ${skipped} invalid or duplicate ${skipped === 1 ? "record" : "records"}.`
          : "") +
        (trimmed > 0
          ? ` Dropped ${trimmed} older ${trimmed === 1 ? "run" : "runs"} past the storage limit.`
          : ""),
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
      <h3 id="data-title">Your data</h3>
      <p className="settings-note">
        {count} saved {count === 1 ? "run" : "runs"}, in this browser only.
      </p>
      <div className="data-actions">
        <button type="button" className="button" onClick={download} disabled={!hasData}>
          Download a backup
        </button>
        <button type="button" className="button" onClick={() => file.current?.click()}>
          Load a backup
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Backup file"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        {!confirming && (
          <button type="button" className="button quiet" disabled={!hasData} onClick={() => setConfirming(true)}>
            Delete everything
          </button>
        )}
      </div>
      {confirming && (
        <div className="data-actions">
          <span>Delete all runs, puzzles, coach history, hard moments and your rank?</span>
          <button
            type="button"
            className="button danger"
            onClick={() => {
              setConfirming(false);
              apply(emptyData(), "Everything is deleted.");
            }}
          >
            Yes, delete
          </button>
          <button type="button" className="button quiet" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      )}
      <p
        className={message?.kind === "error" ? "data-message error" : "data-message"}
        role={message?.kind === "error" ? "alert" : "status"}
      >
        {message?.text}
      </p>
      <More title="Copy and paste a backup">
        <button type="button" className="button" onClick={copy} disabled={!hasData}>
          Copy to clipboard
        </button>
        <label className="data-paste">
          <span>Paste a backup here</span>
          <textarea value={text} rows={3} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        </label>
        <button type="button" className="button" disabled={text.trim() === ""} onClick={() => doImport(text)}>
          Load what I pasted
        </button>
      </More>
    </section>
  );
}
