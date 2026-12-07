import { useQueryClient } from "@tanstack/react-query";
import { useState, type DragEvent } from "react";
import { api } from "../api/client";
import type { ImportResult } from "../api/types";
import Icon from "../components/Icon";
import { errorToast, PageHeader, Stat, toast } from "../components/ui";

const TEMPLATE =
  "Lead Name,Company,Email,Phone Number,Lead Source,Setter,Closer,Deal Stage,Create Date,Amount,Notes\n" +
  "Jane Example,Example Oy,jane@example.com,+358 40 123 4567,Instagram,Sam Setter,Carl Closer,New,2026-12-01,,Asked about pricing\n";

const COLUMNS: [string, string, string][] = [
  ["Lead Name", "Required", "Name, Full Name, Contact"],
  ["Company", "Optional", "Company Name, Business"],
  ["Email", "Optional", "E-mail, Email Address"],
  ["Phone Number", "Optional", "Phone, Phone #, Mobile, Tel"],
  ["Lead Source", "Optional", "Source, Channel, Original Source"],
  ["Setter / Closer", "Optional", "Name or email; Deal Owner maps to Closer"],
  ["Deal Stage", "Optional", "Status, Stage; any pipeline stage except Closed Lost"],
  ["Create Date", "Optional", "Date Created; 2026-12-01, 01.12.2026, 12/01/2026"],
  ["Amount", "Needed for Closed Won", "Deal Value, Total Deal Value, Value"],
  ["Notes", "Optional", "Saved to the lead's timeline"],
];

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const qc = useQueryClient();

  async function run(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await api<ImportResult>(`/import?dry_run=${dryRun}`, { method: "POST", form });
      if (dryRun) setPreview(res);
      else {
        toast(`${res.created} leads imported`);
        setPreview(null);
        setFile(null);
        qc.invalidateQueries();
      }
    } catch (e) {
      errorToast(e);
    } finally {
      setBusy(false);
    }
  }

  function pick(f: File | null | undefined) {
    setFile(f ?? null);
    setPreview(null);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    pick(e.dataTransfer.files?.[0]);
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "clientharbour-import-template.csv" }).click();
    URL.revokeObjectURL(url);
  }

  const step = preview ? 2 : file ? 1 : 0;

  return (
    <>
      <PageHeader
        title="Import leads"
        subtitle="Move your spreadsheet in. CSV or Excel (.xlsx), up to 5 MB. Nothing is saved until you confirm."
        actions={
          <button className="btn-secondary" onClick={downloadTemplate}>
            <Icon name="download" /> Download template
          </button>
        }
      />

      <ol className="mb-6 grid gap-3 sm:grid-cols-3">
        {["Choose your file", "Check the preview", "Import"].map((label, i) => (
          <li key={label} className={`card flex items-center gap-3 p-3.5 ${i === step ? "ring-2 ring-harbour-200" : ""}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${i < step ? "bg-harbour-700 text-white" : i === step ? "bg-harbour-100 text-harbour-800" : "bg-slate-100 text-slate-500"}`}>
              {i < step ? <Icon name="check" /> : i + 1}
            </span>
            <span className={`text-sm ${i === step ? "font-semibold" : "text-slate-600"}`}>{label}</span>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(340px,440px)]">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="card p-5">
            <label
              htmlFor="file"
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
                dragOver ? "border-harbour-500 bg-harbour-50" : "border-slate-300 hover:border-harbour-400 hover:bg-harbour-50/50"
              }`}
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-harbour-100 text-harbour-700">
                <Icon name={file ? "file" : "upload"} className="h-7 w-7" />
              </span>
              {file ? (
                <>
                  <span className="text-base font-semibold">{file.name}</span>
                  <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · click to choose another file</span>
                </>
              ) : (
                <>
                  <span className="text-base font-semibold">Drop your file here, or click to browse</span>
                  <span className="text-xs text-slate-500">.csv or .xlsx · first row must be column headers</span>
                </>
              )}
            </label>
            <input id="file" type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
            <div className="mt-4 flex justify-end">
              <button className="btn-primary" disabled={!file || busy} onClick={() => run(true)}>
                {busy && !preview ? "Checking…" : "Check file"}
              </button>
            </div>
          </div>

          {preview && (
            <div className="card p-5">
              <h2 className="mb-3 font-semibold">Preview</h2>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Stat label="Rows in file" value={preview.total_rows} icon="file" />
                <Stat label="Ready to import" value={preview.ready} icon="check" />
                <Stat label="Duplicates skipped" value={preview.duplicates.length} icon="users" />
                <Stat label="Rows with errors" value={preview.errors.length} danger={preview.errors.length > 0} />
              </div>
              {preview.unmatched_columns.length > 0 && (
                <p className="mt-4 text-sm text-slate-600">
                  <span className="font-medium">Ignored columns:</span> {preview.unmatched_columns.join(", ")}
                </p>
              )}
              {preview.errors.length > 0 && (
                <div className="mt-4 max-h-56 overflow-y-auto rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
                  {preview.errors.map((e, i) => (
                    <div key={i} className="text-red-700">
                      Row {e.row}: {e.message}
                    </div>
                  ))}
                </div>
              )}
              {preview.duplicates.length > 0 && (
                <details className="mt-4 rounded-lg border border-slate-200 p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Duplicates (same email or phone as an existing lead)</summary>
                  <div className="mt-2 max-h-48 overflow-y-auto">
                    {preview.duplicates.map((d) => (
                      <div key={d.row} className="text-slate-600">
                        Row {d.row}: {d.name} {d.email && `· ${d.email}`} {d.phone && `· ${d.phone}`}
                      </div>
                    ))}
                  </div>
                </details>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button className="btn-secondary" onClick={() => pick(null)}>
                  Start over
                </button>
                <button className="btn-primary" disabled={busy || preview.ready === 0} onClick={() => run(false)}>
                  Import {preview.ready} leads
                </button>
              </div>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-5">
          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 bg-harbour-50/60 px-4 py-3">
              <h2 className="text-sm font-semibold">Columns we recognise</h2>
              <p className="text-xs text-slate-500">Headers are matched by name, in any order. Other columns are ignored.</p>
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {COLUMNS.map(([name, need, aliases]) => (
                  <tr key={name}>
                    <td className="px-4 py-2 align-top">
                      <div className="font-medium">{name}</div>
                      <div className="text-xs text-slate-500">{aliases}</div>
                    </td>
                    <td className="px-4 py-2 text-right align-top">
                      <span className={`chip ${need === "Required" ? "bg-harbour-100 text-harbour-800" : "bg-slate-100 text-slate-600"}`}>{need}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card p-4 text-sm text-slate-600">
            <div className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
              <Icon name="shield" className="h-4 w-4 text-harbour-700" /> Good to know
            </div>
            <ul className="list-disc space-y-1 pl-5">
              <li>Leads with an email or phone that already exists are skipped, so importing twice is safe.</li>
              <li>If you're a setter or closer, imported leads are assigned to you.</li>
              <li>The file is read and thrown away. Only the leads are saved.</li>
            </ul>
          </div>
        </aside>
      </div>
    </>
  );
}
