import { Check, Monitor, Moon, Sun } from "lucide-react";
import { desktop } from "./desktop";
import { download } from "./api";
import type { Shared } from "./main";

export type Mode = "light" | "dark" | "system";
const preferences = {
  theme: ["system", "light", "dark"],
  librarySort: ["modified", "created", "title", "opened"],
  libraryView: ["list", "grid"],
  libraryOrder: ["asc", "desc"],
};
function snapshot() {
  return {
    ...Object.fromEntries(
      Object.keys(preferences).map((k) => [k, localStorage.getItem(k)]),
    ),
    split: localStorage.split,
  };
}
export function persistSettings() {
  if (!desktop) return;
  const message: Record<string, string> = { action: "preferences" };
  for (const [key, value] of Object.entries(snapshot()))
    if (typeof value === "string") message[key] = value;
  desktop.postMessage(message);
}
export function transferSettings() {
  download(
    new Blob([JSON.stringify({ studioPreferences: snapshot() })]),
    "Resume Studio settings.json",
  );
}
export function restoreSettings(data: any) {
  const prefs = data?.studioPreferences;
  if (!prefs) return false;
  if (
    !confirm("Apply the imported appearance, library view and pane settings?")
  )
    return true;
  for (const [key, values] of Object.entries(preferences))
    if (values.includes(prefs[key])) localStorage.setItem(key, prefs[key]);
  if (Number(prefs.split) >= 28 && Number(prefs.split) <= 70)
    localStorage.split = Number(prefs.split);
  persistSettings();
  location.reload();
  return true;
}
export function Appearance({
  theme,
  mode,
}: {
  theme: Shared["theme"];
  mode: Mode;
}) {
  return (
    <>
      <strong>Appearance</strong>
      {(
        [
          ["system", "System", Monitor],
          ["light", "Light", Sun],
          ["dark", "Dark", Moon],
        ] as const
      ).map(([id, label, Icon]) => (
        <button key={id} aria-pressed={id === mode} onClick={() => theme(id)}>
          <Icon />
          {label} theme{" "}
          {mode === id && (
            <>
              <span className="spacer" />
              <Check />
            </>
          )}
        </button>
      ))}
      <hr />
      {!desktop && (
        <>
          <button onClick={transferSettings}>Export settings…</button>
          <hr />
        </>
      )}
    </>
  );
}
