import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type DragEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { ImportColumn, ImportResult } from "../api/types";
import Icon from "../components/Icon";
import QuickAdd from "../components/QuickAdd";
import { useOpenLead } from "../components/drawer";
import { errorToast, PageHeader, Stat, toast } from "../components/ui";

const TEMPLATE =
  "First Name,Last Name,Company,Email,Phone Number,LinkedIn URL,Lead Source,Setter,Closer,Deal Stage,Create Date,Amount,Notes\n" +
  "Jane,Example,Example Oy,jane@example.com,+358 40 123 4567,https://www.linkedin.com/in/jane-example,LinkedIn,Sam Setter,Carl Closer,New,2026-12-01,,Asked about pricing\n";

type Source = "file" | "paste" | "sheet" | "one";
type Step = 0 | 1 | 2 | 3;
const SKIP = "skip";

const SOURCES: { key: Source; icon: string; title: string; text: string }[] = [
  { key: "file", icon: "upload", title: "Upload a file", text: "CSV or Excel (.xlsx), up to 5 MB" },
  { key: "paste", icon: "paste", title: "Copy and paste", text: "Straight from Excel, Numbers or Sheets" },
  { key: "sheet", icon: "grid", title: "Google Sheets link", text: "A sheet shared as \"anyone with the link\"" },
  { key: "one", icon: "plus", title: "Add one lead", text: "Type it in by hand" },
];

export default function ImportPage() {
  const qc = useQueryClient();
  const openLead = useOpenLead();
  const [step, setStep] = useState<Step>(0);
  const [source, setSource] = useState<Source>("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const [columns, setColumns] = useState<ImportColumn[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [quickAdd, setQuickAdd] = useState(false);
  const { data: fields } = useQuery({ queryKey: ["import-fields"], queryFn: () => api<{ key: string; label: string }[]>("/import/fields") });

  const ready = source === "file" ? !!file : source === "paste" ? text.trim().length > 0 : source === "sheet" ? sheetUrl.trim().length > 0 : false;

  // The data is sent again on every step: nothing is stored on the server between steps.
  async function call(dryRun: boolean, withMapping: boolean) {
    const form = new FormData();
    if (source === "file" && file) form.append("file", file);
    if (source === "paste") form.append("text", text);
    if (source === "sheet") form.append("sheet_url", sheetUrl.trim());
    if (withMapping) form.append("mapping", JSON.stringify(mapping));
    return api<ImportResult>(`/import?dry_run=${dryRun}`, { method: "POST", form });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      errorToast(e);
    } finally {
      setBusy(false);
    }
  }

  const analyse = () =>
    run(async () => {
      const res = await call(true, false);
      setColumns(res.columns);
      setMapping(Object.fromEntries(res.columns.map((c) => [c.header, c.field])));
      setResult(res);
      setStep(1);
    });
  const review = () => run(async () => { setResult(await call(true, true)); setStep(2); });
  const commit = () =>
    run(async () => {
      const res = await call(false, true);
      setResult(res);
      setStep(3);
      toast(`${res.created} leads imported`);
      qc.invalidateQueries();
    });

  function reset() {
    setStep(0);
    setFile(null);
    setText("");
    setSheetUrl("");
    setColumns([]);
    setResult(null);
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "clientharbour-import-template.csv" }).click();
    URL.revokeObjectURL(url);
  }

  const chosen = Object.values(mapping).filter((v) => v !== SKIP);
  const doubled = new Set(chosen.filter((v, i) => chosen.indexOf(v) !== i));
  const hasName = chosen.includes("name") || chosen.includes("first_name") || chosen.includes("email");
  const labelOf = (k: string) => fields?.find((f) => f.key === k)?.label ?? k;

  return (
    <>
      <PageHeader
        title="Import leads"
        subtitle="Bring your leads in from a file, a copy and paste, or a Google Sheet. Columns are matched for you. Nothing is saved until you confirm."
        actions={
          <button className="btn-secondary" onClick={downloadTemplate}>
            <Icon name="download" /> Download template
          </button>
        }
      />

      <ol className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {["Choose where from", "Match columns", "Review", "Done"].map((label, i) => (
          <li key={label} className={`card flex items-center gap-3 p-3 ${i === step ? "ring-2 ring-harbour-200" : ""}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${i < step ? "bg-harbour-700 text-white" : i === step ? "bg-harbour-100 text-harbour-800" : "bg-slate-100 text-slate-500"}`}>
              {i < step ? <Icon name="check" /> : i + 1}
            </span>
            <span className={`text-sm ${i === step ? "font-semibold" : "text-slate-600"}`}>{label}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="grid gap-6 lg:grid-cols-[1fr_minmax(300px,380px)]">
          <div className="card min-w-0 p-5">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {SOURCES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => (s.key === "one" ? setQuickAdd(true) : setSource(s.key))}
                  className={`flex min-h-24 flex-col items-start gap-1 rounded-xl border p-3.5 text-left transition ${source === s.key && s.key !== "one" ? "border-harbour-500 bg-harbour-50 ring-2 ring-harbour-200" : "border-slate-200 hover:border-harbour-300 hover:bg-harbour-50/50"}`}
                >
                  <Icon name={s.icon} className="h-5 w-5 text-harbour-700" />
                  <span className="text-sm font-semibold text-slate-900">{s.title}</span>
                  <span className="text-xs text-slate-500">{s.text}</span>
                </button>
              ))}
            </div>
            <div className="mt-5">
              {source === "file" && <FileDrop file={file} onFile={setFile} />}
              {source === "paste" && (
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Paste your rows here, including the header row</span>
                  <textarea
                    rows={10}
                    className="font-mono text-xs"
                    placeholder={"Name\tEmail\tPhone\nJane Example\tjane@example.com\t+358 40 123 4567"}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <span className="mt-1 block text-xs text-slate-500">Select the cells in your spreadsheet, press Ctrl+C (Cmd+C on a Mac), click in the box and press Ctrl+V (Cmd+V).</span>
                </label>
              )}
              {source === "sheet" && (
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Google Sheets link</span>
                  <input type="url" placeholder="https://docs.google.com/spreadsheets/d/..." value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} />
                  <span className="mt-1 block text-xs text-slate-500">
                    In Google Sheets: Share › General access › "Anyone with the link" (Viewer) › Copy link. We read the tab that is open in the link.
                  </span>
                </label>
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button className="btn-primary" disabled={!ready || busy} onClick={analyse}>
                {busy ? "Reading…" : "Next: match columns"}
              </button>
            </div>
          </div>
          <Tips />
        </div>
      )}

      {step === 1 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-semibold">Match your columns to ClientHarbour fields</h2>
              <p className="text-sm text-slate-500">
                We matched {columns.filter((c) => mapping[c.header] !== SKIP).length} of {columns.length} columns. Check them, then change anything that looks wrong.
              </p>
            </div>
            <span className="text-sm text-slate-500">{result?.total_rows ?? 0} rows found</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Column in your data</th>
                  <th className="px-5 py-2.5">Preview</th>
                  <th className="px-5 py-2.5">Import as</th>
                  <th className="px-5 py-2.5">Matched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {columns.map((c) => {
                  const v = mapping[c.header] ?? SKIP;
                  const changed = v !== c.field;
                  return (
                    <tr key={c.header} className={v === SKIP ? "bg-slate-50/60 text-slate-500" : ""}>
                      <td className="px-5 py-2.5 font-medium">{c.header}</td>
                      <td className="max-w-[260px] px-5 py-2.5 text-xs text-slate-500">
                        <div className="truncate">{c.samples.length ? c.samples.join(" · ") : "(empty)"}</div>
                      </td>
                      <td className="px-5 py-2.5">
                        <select
                          aria-label={`Import ${c.header} as`}
                          className={`min-h-9 py-1 ${doubled.has(v) ? "border-amber-400" : ""}`}
                          value={v}
                          onChange={(e) => setMapping((m) => ({ ...m, [c.header]: e.target.value }))}
                        >
                          <option value={SKIP}>Don't import</option>
                          {fields?.map((f) => (
                            <option key={f.key} value={f.key}>{f.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-2.5">
                        <MatchBadge method={changed ? "you" : v === SKIP ? null : c.method} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
            <div className="text-sm">
              {doubled.size > 0 && <p className="text-amber-700">Two columns are set to {[...doubled].map(labelOf).join(", ")}. Keep one, set the other to "Don't import".</p>}
              {!hasName && <p className="text-amber-700">Match a column to Lead name, First name or Email so each lead has a name.</p>}
            </div>
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => setStep(0)}>Back</button>
              <button className="btn-primary" disabled={busy || doubled.size > 0 || !hasName} onClick={review}>
                {busy ? "Checking…" : "Next: review"}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 2 && result && (
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Review before importing</h2>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Rows found" value={result.total_rows} icon="file" />
            <Stat label="Ready to import" value={result.ready} icon="check" />
            <Stat label="Duplicates skipped" value={result.duplicates.length} icon="users" />
            <Stat label="Rows with problems" value={result.errors.length} danger={result.errors.length > 0} />
          </div>
          {result.errors.length > 0 && (
            <Box tone="red" title="These rows will be skipped">
              {result.errors.map((e, i) => (
                <div key={i}>Row {e.row}: {e.message}</div>
              ))}
            </Box>
          )}
          {result.duplicates.length > 0 && (
            <Box tone="slate" title="Already in ClientHarbour (same email or phone), skipped">
              {result.duplicates.map((d) => (
                <div key={d.row}>Row {d.row}: {d.name} {d.email && `· ${d.email}`} {d.phone && `· ${d.phone}`}</div>
              ))}
            </Box>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setStep(1)}>Back</button>
            <button className="btn-primary" disabled={busy || result.ready === 0} onClick={commit}>
              {busy ? "Importing…" : `Import ${result.ready} leads`}
            </button>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Icon name="check" className="h-7 w-7" />
          </span>
          <h2 className="text-lg font-semibold">{result.created} leads imported</h2>
          <p className="text-sm text-slate-500">
            {result.duplicates.length} duplicates and {result.errors.length} rows with problems were skipped.
          </p>
          <div className="flex gap-2">
            <Link to="/leads" className="btn-primary">See your leads</Link>
            <button className="btn-secondary" onClick={reset}>Import more</button>
          </div>
        </div>
      )}

      <QuickAdd
        open={quickAdd}
        onClose={() => setQuickAdd(false)}
        onCreated={(id) => {
          setQuickAdd(false);
          openLead(id);
        }}
      />
    </>
  );
}

function FileDrop({ file, onFile }: { file: File | null; onFile: (f: File | null) => void }) {
  const [over, setOver] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    onFile(e.dataTransfer.files?.[0] ?? null);
  };
  return (
    <>
      <label
        htmlFor="file"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${over ? "border-harbour-500 bg-harbour-50" : "border-slate-300 hover:border-harbour-400 hover:bg-harbour-50/50"}`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-harbour-100 text-harbour-700">
          <Icon name={file ? "file" : "upload"} className="h-6 w-6" />
        </span>
        {file ? (
          <>
            <span className="text-base font-semibold">{file.name}</span>
            <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · click to choose another file</span>
          </>
        ) : (
          <>
            <span className="text-base font-semibold">Drop your file here, or click to browse</span>
            <span className="text-xs text-slate-500">.csv or .xlsx · exports from HubSpot, Salesforce and Pipedrive work as they are</span>
          </>
        )}
      </label>
      <input id="file" type="file" accept=".csv,.xlsx,.tsv,.txt" className="sr-only" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </>
  );
}

function MatchBadge({ method }: { method: ImportColumn["method"] | "you" }) {
  if (method === "name") return <span className="chip bg-emerald-50 text-emerald-700"><Icon name="check" className="h-3 w-3" /> By column name</span>;
  if (method === "values") return <span className="chip bg-harbour-50 text-harbour-800"><Icon name="sparkle" className="h-3 w-3" /> From the values</span>;
  if (method === "you") return <span className="chip bg-slate-100 text-slate-700">Set by you</span>;
  return <span className="chip bg-slate-100 text-slate-500">Not imported</span>;
}

function Box({ tone, title, children }: { tone: "red" | "slate"; title: string; children: ReactNode }) {
  return (
    <details open={tone === "red"} className={`mt-4 rounded-lg border p-3 text-sm ${tone === "red" ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 text-slate-600"}`}>
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-2 max-h-56 overflow-y-auto">{children}</div>
    </details>
  );
}

function Tips() {
  return (
    <aside className="card p-4 text-sm text-slate-600">
      <div className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
        <Icon name="shield" className="h-4 w-4 text-harbour-700" /> How matching works
      </div>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Columns are matched by name, including the names HubSpot, Salesforce and Pipedrive use in their exports ("First Name", "Lead Status", "Person - Email"...).</li>
        <li>Columns with unclear names are matched by what is inside them: emails, phone numbers, LinkedIn links and dates.</li>
        <li>You see every match and can change it before anything is saved.</li>
        <li>Leads with an email or phone that already exists are skipped, so importing twice is safe.</li>
        <li>If you're a setter or closer, imported leads are assigned to you.</li>
        <li>Your data is read and thrown away. Only the leads are saved.</li>
      </ul>
    </aside>
  );
}
