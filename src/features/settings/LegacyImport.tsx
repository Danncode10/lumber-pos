import { useRef, useState } from "react";
import { legacyApi, type ImportSummary, type IssueKind, type LegacyFiles, type LegacyPreview } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";
import { peso, stockText } from "../../lib/format";

/** How each kind of issue reads in the summary (the old system's words where it has them). */
export const ISSUE_LABELS: Record<IssueKind, string> = {
  skipped: "Left out",
  codeGiven: "Given a new item code",
  unitChanged: "Um not known, set to pc",
  negativeStock: "Stock on Hand blank or below zero: comes in as NaN (not counted yet)",
  badNumber: "Number couldn't be read (set to 0)",
  shortened: "Text shortened",
  noPrice: "No Cash Price yet",
};

type Sorted = { stock: File | null; categories: File | null; customers: File | null; suppliers: File | null };

/** Which chosen file is which: the products export (stock_mstr), the category list, the customer table (c1) and the supplier table (s1). */
export function sortFiles(files: File[]): Sorted {
  let stock = files.find((f) => /stock_mstr/i.test(f.name)) ?? null;
  const categories = files.find((f) => /categ/i.test(f.name) && f !== stock) ?? null;
  const customers = files.find((f) => f !== stock && f !== categories && /(^|[._-])c1\.txt$|custom/i.test(f.name)) ?? null;
  const suppliers =
    files.find((f) => f !== stock && f !== categories && f !== customers && /(^|[._-])s1\.txt$|suppl/i.test(f.name)) ?? null;
  // One file with another name: take it as the products export.
  if (!stock && files.length === 1 && !categories && !customers && !suppliers) stock = files[0] ?? null;
  return { stock, categories, customers, suppliers };
}

/** The export's text. bcp writes the Windows code page, not UTF-8: fall back to it (keeps Ñ). */
async function readText(file: File): Promise<string> {
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsArrayBuffer(file);
  });
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

const n = (v: number) => v.toLocaleString("en-PH");

type Phase = "idle" | "reading" | "preview" | "importing";

/**
 * Settings → Import from old system. Choose the export files → preview (counts, issues, a
 * sample) → Import. Everything is saved in one go, and only into an empty store.
 */
export function LegacyImport() {
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [files, setFiles] = useState<LegacyFiles | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [preview, setPreview] = useState<LegacyPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<{ error: AppError; retry: () => void } | null>(null);
  const [done, setDone] = useState<ImportSummary | null>(null);

  const reset = () => {
    setPhase("idle");
    setFiles(null);
    setNames([]);
    setPreview(null);
    setProblem(null);
    setError(null);
  };

  const runPreview = async (chosen: LegacyFiles) => {
    setPhase("reading");
    setError(null);
    try {
      setPreview(await legacyApi.preview(chosen));
      setPhase("preview");
    } catch (err) {
      setPhase("idle");
      setError({ error: err as AppError, retry: () => void runPreview(chosen) });
    }
  };

  const choose = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (input.current) input.current.value = ""; // choosing the same files again still counts
    if (picked.length === 0) return;
    reset();
    setDone(null);
    const { stock, categories, customers, suppliers } = sortFiles(picked);
    if (!stock) {
      setProblem("Choose stock_mstr.txt too: it is the products file of the export.");
      return;
    }
    setNames([stock, categories, customers, suppliers].flatMap((f) => (f ? [f.name] : [])));
    setPhase("reading");
    try {
      const chosen = {
        stock: await readText(stock),
        categories: categories ? await readText(categories) : null,
        customers: customers ? await readText(customers) : null,
        suppliers: suppliers ? await readText(suppliers) : null,
      };
      setFiles(chosen);
      await runPreview(chosen);
    } catch {
      setPhase("idle");
      setProblem("Those files could not be read. Copy them to this computer first, then choose them again.");
    }
  };

  const runImport = async () => {
    if (!files) return;
    setPhase("importing");
    setError(null);
    try {
      const summary = await legacyApi.import(files);
      reset();
      setDone(summary);
    } catch (err) {
      setPhase("preview");
      setError({ error: err as AppError, retry: () => void runImport() });
    }
  };

  const busy = phase === "reading" || phase === "importing";
  const storeIsEmpty = preview !== null && preview.storeProducts === 0 && preview.storeSales === 0;

  return (
    <div className="panel-box" aria-labelledby="legacy-title">
      <h2 className="panel-box__title" id="legacy-title">
        Import from old system
      </h2>
      <p className="form__hint">
        Brings in the products of the old back-office program: item code, description, category, Um, Stock on Hand, Cash
        Price and Unit Price (cost). Choose <strong>stock_mstr.txt</strong> from its export, and <strong>category.txt</strong>{" "}
        to get the category names, <strong>dbo.c1.txt</strong> (in the export's trhata folder) to bring in their customers, and{" "}
        <strong>dbo.s1.txt</strong> for their suppliers. You see everything first; nothing is saved until you press Import. It only goes into an empty
        store.
      </p>
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label="Export files"
        multiple
        accept=".txt,.csv,text/plain"
        onChange={(e) => void choose(e.target.files)}
      />

      {error && <ErrorBanner error={error.error} onRetry={error.retry} />}
      {problem && (
        <div className="banner banner--error" role="alert">
          <span>{problem}</span>
        </div>
      )}
      {done && (
        <div className="banner banner--ok" role="status">
          <span>
            Imported {n(done.products)} products{done.hidden > 0 ? ` (${n(done.hidden)} hidden)` : ""}
            {done.categories > 0 ? ` and ${n(done.categories)} new categories` : ""}
            {done.customers > 0 ? `, and ${n(done.customers)} customers` : ""}
            {done.suppliers > 0 ? `, and ${n(done.suppliers)} suppliers` : ""}. Open Products to see them.
          </span>
        </div>
      )}

      {phase !== "preview" && phase !== "importing" && (
        <div className="row row--wrap">
          <button type="button" className="btn" onClick={() => input.current?.click()} disabled={busy}>
            {phase === "reading" ? "Reading the files…" : "Choose export files…"}
          </button>
        </div>
      )}

      {preview && (phase === "preview" || phase === "importing") && (
        <div className="import">
          <p>
            <strong>{n(preview.products)} products</strong> in {names.join(" and ")}
            {preview.hidden > 0 ? `, ${n(preview.hidden)} of them hidden (not active in the old system)` : ""};{" "}
            {n(preview.withStock)} have stock
            {preview.notCounted > 0 ? `, ${n(preview.notCounted)} come in as NaN (not counted yet)` : ""}; {n(preview.categories.length)} categories
            {preview.customers > 0 ? `; ${n(preview.customers)} customers for the CUSTOMER box` : ""}
            {preview.suppliers > 0 ? `; ${n(preview.suppliers)} suppliers` : ""}.
          </p>

          {!storeIsEmpty && (
            <div className="banner banner--error" role="alert">
              <span>
                This store already has {n(preview.storeProducts)} products and {n(preview.storeSales)} sales. The import only goes
                into an empty store.
                {import.meta.env.DEV ? " Clear it first with Developer tools → Clear all data." : ""}
              </span>
            </div>
          )}

          <h3 className="import__title">
            {preview.issuesTotal === 0 ? "No problems found" : `Check these first (${n(preview.issuesTotal)})`}
          </h3>
          {preview.issueCounts.length > 0 && (
            <ul className="plain-list">
              {preview.issueCounts.map((c) => (
                <li key={c.kind}>
                  <span>{ISSUE_LABELS[c.kind]}</span>
                  <strong>{n(c.count)}</strong>
                </li>
              ))}
            </ul>
          )}
          {preview.issues.length > 0 && (
            <div className="table-wrap table-wrap--scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th className="num">Line</th>
                    <th>Item</th>
                    <th>What happened</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.issues.map((i, k) => (
                    <tr key={k}>
                      <td className="num">{i.line}</td>
                      <td>{i.item}</td>
                      <td>{i.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {preview.issuesTotal > preview.issues.length && (
            <p className="form__hint">
              Showing the first {n(preview.issues.length)} of {n(preview.issuesTotal)}.
            </p>
          )}

          <h3 className="import__title">First {preview.sample.length} products</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Item code</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Um</th>
                  <th className="num">Stock on Hand</th>
                  <th className="num">Cash Price</th>
                  <th className="num">Unit Price</th>
                  <th className="num">Credit</th>
                  <th>Stante</th>
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((p) => (
                  <tr key={p.line} className={p.active ? undefined : "is-hidden"}>
                    <td>{p.sku}</td>
                    <td>{p.name}</td>
                    <td>{p.category}</td>
                    <td>{p.unit}</td>
                    <td className="num">{stockText(p)}</td>
                    <td className="num">{peso(p.priceCents)}</td>
                    <td className="num">{peso(p.costCents)}</td>
                    <td className="num">{p.levels.creditCents > 0 ? peso(p.levels.creditCents) : "—"}</td>
                    <td>{p.location || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="form__hint">Prices come in as they are in the old system; this app treats every price as VAT-inclusive.</p>

          <div className="row row--wrap">
            <button type="button" className="btn btn--primary" onClick={() => void runImport()} disabled={busy || !storeIsEmpty}>
              {phase === "importing" ? "Importing…" : `Import ${n(preview.products)} products`}
            </button>
            <button type="button" className="btn" onClick={() => input.current?.click()} disabled={busy}>
              Choose other files
            </button>
            <button type="button" className="btn btn--ghost" onClick={reset} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
