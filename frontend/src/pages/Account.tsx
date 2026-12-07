import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useMe } from "../api/hooks";
import { errorToast, Field, PageHeader, toast } from "../components/ui";
import { ROLE_LABELS } from "../lib/format";

export default function Account() {
  const { data: me } = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) return errorToast(new Error("New passwords don't match"));
    try {
      await api("/auth/password", { method: "POST", body: { current_password: current, new_password: next } });
      toast("Password changed. Other devices were signed out.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      errorToast(err);
    }
  }

  return (
    <>
      <PageHeader title="Your account" subtitle={me ? `${me.email} · ${ROLE_LABELS[me.role]}` : undefined} />
      <form onSubmit={submit} className="card flex max-w-md flex-col gap-3 p-4">
        <Field label="Current password">
          <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="New password" hint="At least 10 characters. A short sentence works well.">
          <input type="password" autoComplete="new-password" minLength={10} required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Repeat new password">
          <input type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <button className="btn-primary self-end">Change password</button>
      </form>
    </>
  );
}
