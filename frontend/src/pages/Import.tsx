import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import type { ImportResult } from "../api/types";
import { errorToast, PageHeader, Stat, toast } from "../components/ui";

const TEMPLATE =
  "Lead Name,Company,Email,Phone #,Source,Setter,Closer,Status,Date Created,Total Deal Value,Notes\n" +
  "Jane Example,Example Oy,jane@example.com,+358 40 123 4567,Instagram,Sam Setter,Carl Closer,New,2026-12-01,,Asked about pricing\n";

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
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

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "clientharbour-import-template.csv" }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <PageHeader
        title="Import leads"
        subtitle="Move your spreadsheet in. CSV or Excel (.xlsx), up to 5 MB. Nothing is saved until you confirm."
        actions={
          <button className="btn-secondary" onClick={downloadTemplate}>
            ⇩ Template
          </button>
        }
      />
      <div className="card max-w-2xl p-4">
        <label
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-harbour-500"
          htmlFor="file"
        >
          <span className="text-2xl">⇪</span>
          <span className="text-sm font-medium">{file ? file.name : "Choose a .csv or .xlsx file"}</span>
          <span className="text-xs text-slate-500">Columns are matched by name: Lead Name, Email, Phone #, Source, Setter, Closer, Status, Date Created, Total Deal Value, Notes</span>
        </label>
        <input
          id="file"
          type="file"
          accept=".csv,.xlsx"
          className="sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setPreview(null);
          }}
        />
        <div className="mt-3 flex justify-end">
          <button className="btn-primary" disabled={!file || busy} onClick={() => run(true)}>
            Check file
          </button>
        </div>
      </div>

      {preview && (
        <div className="mt-5 max-w-2xl">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Rows in file" value={preview.total_rows} />
            <Stat label="Ready to import" value={preview.ready} />
            <Stat label="Duplicates skipped" value={preview.duplicates.length} />
            <Stat label="Rows with errors" value={preview.errors.length} danger={preview.errors.length > 0} />
          </div>
          {preview.unmatched_columns.length > 0 && (
            <p className="mt-3 text-sm text-slate-600">Ignored columns: {preview.unmatched_columns.join(", ")}</p>
          )}
          {preview.errors.length > 0 && (
            <div className="card mt-3 max-h-56 overflow-y-auto p-3 text-sm">
              {preview.errors.map((e, i) => (
                <div key={i} className="text-red-700">
                  Row {e.row}: {e.message}
                </div>
              ))}
            </div>
          )}
          {preview.duplicates.length > 0 && (
            <details className="card mt-3 p-3 text-sm">
              <summary className="cursor-pointer">Duplicates (same email or phone as an existing lead)</summary>
              {preview.duplicates.map((d) => (
                <div key={d.row} className="text-slate-600">
                  Row {d.row}: {d.name} {d.email && `· ${d.email}`} {d.phone && `· ${d.phone}`}
                </div>
              ))}
            </details>
          )}
          <div className="mt-4 flex justify-end">
            <button className="btn-primary" disabled={busy || preview.ready === 0} onClick={() => run(false)}>
              Import {preview.ready} leads
            </button>
          </div>
        </div>
      )}
    </>
  );
}
