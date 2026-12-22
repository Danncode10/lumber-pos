import { Icon } from "./Icon";

/**
 * "Edit / Delete" at the end of a line's description, shown when the line is pointed at (always on a touch screen);
 * only the pencil on a small monitor, so the item's name stays readable.
 * A click on it is a click on its line, which opens the small window. Put it in a `td` with the class `rowedit__cell`.
 */
export function RowEdit({ name, disabled = false }: { name: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      className="rowedit__chip"
      aria-label={`Edit or delete ${name}`}
      title="Edit / Delete"
      disabled={disabled}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Icon name="pencil" size={14} /> <span className="rowedit__words">Edit / Delete</span>
    </button>
  );
}
