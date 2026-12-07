import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useLeadMutation, useSettings } from "../api/hooks";
import type { Lead, LeadDetail, SaleType, Status } from "../api/types";
import { isoDate } from "../lib/format";
import { errorToast, Field, Modal, toast } from "./ui";

type Pending = { lead: Lead; status: Status; position?: number };

/** Returns a function to request a status change and the dialog that asks for required info. */
export function useMover() {
  const [pending, setPending] = useState<Pending | null>(null);
  const { data: settings } = useSettings();
  const labels = settings?.status_labels;

  const move = useLeadMutation((v: { id: number; body: Record<string, unknown> }) =>
    api<LeadDetail>(`/leads/${v.id}/move`, { method: "POST", body: v.body }),
  );

  function needsInput(lead: Lead, status: Status) {
    if (status === "lost") return true;
    if (status === "won") return true; // confirm value and sale type
    if (status === "deposit") return lead.deposits <= 0;
    return false;
  }

  function requestMove(lead: Lead, status: Status, position?: number) {
    if (lead.status === status && position === undefined) return;
    if (lead.status !== status && needsInput(lead, status)) {
      setPending({ lead, status, position });
      return;
    }
    move.mutate(
      { id: lead.id, body: { status, position } },
      { onError: errorToast },
    );
  }

  const dialog = pending && labels && (
    <MoveForm
      key={`${pending.lead.id}-${pending.status}`}
      pending={pending}
      label={labels[pending.status]}
      lossReasons={settings?.loss_reasons ?? []}
      busy={move.isPending}
      onCancel={() => setPending(null)}
      onSubmit={(extra) =>
        move.mutate(
          { id: pending.lead.id, body: { status: pending.status, position: pending.position, ...extra } },
          {
            onSuccess: () => {
              toast(`Moved to ${labels[pending.status]}`);
              setPending(null);
            },
            onError: errorToast,
          },
        )
      }
    />
  );

  return { requestMove, dialog, moving: move.isPending };
}

function MoveForm({
  pending,
  label,
  lossReasons,
  busy,
  onCancel,
  onSubmit,
}: {
  pending: Pending;
  label: string;
  lossReasons: string[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (extra: Record<string, unknown>) => void;
}) {
  const { lead, status } = pending;
  const [reason, setReason] = useState(lead.loss_reason ?? "");
  const [value, setValue] = useState(lead.deal_value ? String(lead.deal_value) : "");
  const [saleType, setSaleType] = useState<SaleType | "">(lead.sale_type ?? "");
  const [deposit, setDeposit] = useState("");
  const [depositDate, setDepositDate] = useState(isoDate(new Date()));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (status === "lost") onSubmit({ loss_reason: reason });
    if (status === "won") {
      onSubmit({ deal_value: Number(value), sale_type: saleType || undefined });
      return;
    }
    if (status === "deposit")
      onSubmit({ deposit_amount: Number(deposit), deposit_date: depositDate, deal_value: value ? Number(value) : undefined });
  }

  return (
    <Modal open onClose={onCancel} title={`Move "${lead.name}" to ${label}`}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {status === "lost" && (
          <Field label="Loss reason (required)">
            <div className="grid grid-cols-2 gap-2">
              {lossReasons.map((r) => (
                <button
                  type="button"
                  key={r}
                  onClick={() => setReason(r)}
                  className={`btn border ${reason === r ? "border-harbour-700 bg-harbour-50 text-harbour-800" : "border-slate-300 bg-surface"}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </Field>
        )}
        {(status === "won" || status === "deposit") && (
          <Field label={status === "won" ? "Total deal value (required)" : "Total deal value"}>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              required={status === "won"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus={status === "won"}
            />
          </Field>
        )}
        {status === "won" && (
          <Field label="Sale type" hint="Leave empty to set it from the meeting history">
            <select value={saleType} onChange={(e) => setSaleType(e.target.value as SaleType | "")}>
              <option value="">Auto</option>
              <option value="one_call">1-Call Sale</option>
              <option value="follow_up">Follow-Up Sale</option>
            </select>
          </Field>
        )}
        {status === "deposit" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Deposit amount (required)">
              <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={deposit} onChange={(e) => setDeposit(e.target.value)} autoFocus />
            </Field>
            <Field label="Paid on">
              <input type="date" required value={depositDate} onChange={(e) => setDepositDate(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy || (status === "lost" && !reason)}>
            Move to {label}
          </button>
        </div>
      </form>
    </Modal>
  );
}
