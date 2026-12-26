import { useEffect } from "react";

type Message = Record<string, string>;
declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        studio?: { postMessage: (message: Message) => void };
      };
    };
    studioFlush?: () => Promise<boolean>;
    studioCommand?: (name: string) => void;
  }
}
export const desktop = window.webkit?.messageHandlers?.studio;
document.documentElement.classList.toggle("mac", !!desktop);

export function nativeFile(data: Blob, name: string, action = "export") {
  const reader = new FileReader();
  reader.onerror = () =>
    alert("The file couldn’t be prepared. Please try again.");
  reader.onload = () =>
    desktop?.postMessage({
      action,
      name,
      data: String(reader.result).split(",")[1],
    });
  reader.readAsDataURL(data);
}

export function useCommands(commands: Record<string, () => void>) {
  useEffect(() => {
    function run(name: string) {
      const field = document.activeElement;
      if (
        ["undo", "redo"].includes(name) &&
        field?.matches("input,textarea") &&
        !field.closest(".editor,.quick")
      ) {
        document.execCommand(name);
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      commands[name]?.();
    }
    window.studioCommand = run;
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        !(e.metaKey || e.ctrlKey) ||
        e.altKey ||
        (e.ctrlKey && e.metaKey)
      )
        return;
      const name = (
        {
          s: "save",
          f: "find",
          n: "new",
          o: "import",
          z: e.shiftKey ? "redo" : "undo",
          ",": "settings",
          "+": "zoomIn",
          "=": "zoomIn",
          "-": "zoomOut",
          p: "print",
        } as Record<string, string>
      )[e.key.toLowerCase()];
      if (!commands[name] || (name === "print" && !desktop)) return;
      if (
        ["undo", "redo"].includes(name) &&
        document.activeElement?.matches("input,textarea") &&
        !document.activeElement.closest(".editor,.quick")
      )
        return;
      e.preventDefault();
      run(name);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      delete window.studioCommand;
    };
  });
}
export function press(selector: string) {
  document.querySelector<HTMLButtonElement>(selector)?.click();
}
