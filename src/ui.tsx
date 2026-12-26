import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Ellipsis,
  ChevronUp,
  ChevronDown,
  Copy,
  Trash2,
  Bold,
  Italic,
  Link,
  RemoveFormatting,
} from "lucide-react";
import { clone, move, edit, type Field, type Mark } from "./model";

export function Menu({
  label,
  face = <Ellipsis />,
  children,
  cls = "",
}: {
  label: string;
  face?: ReactNode;
  children: ReactNode;
  cls?: string;
}) {
  const button = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [open, set] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const m = menu.current!;
    function place() {
      const b = button.current!.getBoundingClientRect();
      if (b.bottom < 0 || b.top > innerHeight) {
        set(false);
        return;
      }
      m.style.left =
        Math.max(6, Math.min(innerWidth - m.offsetWidth - 8, b.left)) + "px";
      const top =
        b.bottom + m.offsetHeight + 12 > innerHeight
          ? b.top - m.offsetHeight - 5
          : b.bottom + 5;
      m.style.top =
        Math.max(
          document.documentElement.classList.contains("mac") ? 32 : 6,
          top,
        ) + "px";
    }
    place();
    function close(e: Event) {
      if (
        !m.contains(e.target as Node) &&
        !button.current?.contains(e.target as Node)
      )
        set(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        set(false);
        button.current?.focus();
      }
      if (
        e.key === "Tab" &&
        !m.contains(e.target as Node) &&
        e.target !== button.current
      ) {
        set(false);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Tab") {
        e.preventDefault();
        const items = [
          ...m.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
        ];
        const position = items.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        const back = e.key === "ArrowUp" || e.shiftKey;
        const next =
          position < 0
            ? back
              ? items.length - 1
              : 0
            : (position + (back ? -1 : 1) + items.length) % items.length;
        items[next]?.focus();
      }
    }
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", place, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", place, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      <button
        ref={button}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={label}
        title={label}
        className={cls}
        onClick={() => set(!open)}
      >
        {face}
      </button>
      {open &&
        createPortal(
          <div ref={menu} className="menu" onClick={() => set(false)}>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
function SortRow({
  id,
  children,
}: {
  id: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 5 : undefined,
        opacity: isDragging ? 0.65 : 1,
      }}
    >
      {children(
        <button
          className="grip"
          title="Drag to reorder"
          {...attributes}
          {...listeners}
        >
          <GripVertical />
        </button>,
      )}
    </div>
  );
}
type SortProps<T> = {
  items: T[];
  save: () => void;
  render: (
    x: T,
    handle: ReactNode,
    actions: (extra?: ReactNode) => ReactNode,
    i: number,
  ) => ReactNode;
};
export function Sort<T extends { id: string }>({
  items,
  save,
  render,
}: SortProps<T>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function shift(i: number, j: number) {
    move(items, i, j);
    save();
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id)
          shift(
            items.findIndex((x) => x.id === active.id),
            items.findIndex((x) => x.id === over.id),
          );
      }}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {items.map((x, i) => (
          <SortRow key={x.id} id={x.id}>
            {(handle) =>
              render(
                x,
                handle,
                (extra) => (
                  <Menu label="More actions">
                    {extra}
                    <button disabled={!i} onClick={() => shift(i, i - 1)}>
                      <ChevronUp />
                      Move up
                    </button>
                    <button
                      disabled={i === items.length - 1}
                      onClick={() => shift(i, i + 1)}
                    >
                      <ChevronDown />
                      Move down
                    </button>
                    <button
                      onClick={() => {
                        items.splice(i + 1, 0, clone(x));
                        save();
                      }}
                    >
                      <Copy />
                      Duplicate
                    </button>
                    <button
                      className="bad"
                      onClick={() => {
                        items.splice(i, 1);
                        save();
                      }}
                    >
                      <Trash2 />
                      Delete
                    </button>
                  </Menu>
                ),
                i,
              )
            }
          </SortRow>
        ))}
      </SortableContext>
    </DndContext>
  );
}
export type Save = (key?: string) => void;
export function Text({
  f,
  label,
  save,
  bullet = false,
}: {
  f: Field;
  label: string;
  save: Save;
  bullet?: boolean;
}) {
  const [range, select] = useState([0, 0]);
  const [from, to] = range;
  function format(style?: Mark["style"]) {
    const url =
      style === "link"
        ? prompt(
            "Link address",
            f.marks.find(
              (m) => m.style === "link" && m.from <= from && m.to >= to,
            )?.url ?? "https://",
          )
        : undefined;
    if (style === "link" && !url) return;
    const remove =
      f.marks.some((m) => m.style === style && m.from <= from && m.to >= to) &&
      style !== "link";
    f.marks = f.marks.flatMap((m) => {
      if ((style && style !== m.style) || m.from >= to || m.to <= from)
        return [m];
      return [
        ...(m.from < from ? [{ ...m, to: from }] : []),
        ...(m.to > to ? [{ ...m, from: to }] : []),
      ];
    });
    if (style && !remove)
      f.marks.push({ from, to, style, url: url || undefined });
    save();
  }
  const props = {
    id: f.id,
    value: f.text,
    "aria-label": label,
    maxLength: 12000,
    placeholder: bullet ? "Describe your contribution…" : "",
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      edit(f, e.target.value);
      save(f.id);
    },
    onSelect: (
      e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) =>
      select([e.currentTarget.selectionStart!, e.currentTarget.selectionEnd!]),
    onBlur: () => select([0, 0]),
  };
  return (
    <div className="field">
      {!bullet && <label htmlFor={f.id}>{label}</label>}
      {bullet ? <textarea rows={2} {...props} /> : <input {...props} />}
      {to > from && (
        <div className="format" onMouseDown={(e) => e.preventDefault()}>
          <button title="Bold" onClick={() => format("bold")}>
            <Bold />
          </button>
          <button title="Italic" onClick={() => format("italic")}>
            <Italic />
          </button>
          <button title="Link" onClick={() => format("link")}>
            <Link />
          </button>
          <button title="Clear formatting" onClick={() => format()}>
            <RemoveFormatting />
          </button>
        </div>
      )}
    </div>
  );
}
