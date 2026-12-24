"use client";

import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { ROLES, type Role } from "@/lib/types";

type Member = { id: string; userId: string; name: string; email: string; role: Role };
type Payload = { members: Member[]; invites: { id: string; email: string; role: Role; expiresAt: string }[] };

export default function TeamPage() {
  const { role, user } = useSession();
  const { data, error, loading, reload } = useLoad<Payload>("/api/team");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const manage = can(role, "team");

  if (loading) return <Loading label="Loading team" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setFormError("");
    try {
      await api("/api/team", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          password: form.get("password"),
          role: form.get("role"),
        }),
      });
      formEl.reset();
      setNotice("Teammate added. They can sign in with that email and permanent password, or with Google if that Google account uses the same email.");
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add");
    }
  }

  async function inviteGoogle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setFormError("");
    try {
      await api("/api/invites", {
        method: "POST",
        body: JSON.stringify({ email: form.get("email"), role: form.get("role") }),
      });
      formEl.reset();
      setNotice("Google invite saved. They join this workspace when they continue with Google using that email.");
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save the Google invite");
    }
  }

  const choices = ROLES.filter((item) => (role === "OWNER" ? true : item !== "OWNER"));

  return (
    <div>
      <PageHeader eyebrow="People" title="Team" description={`${data.members.length} ${data.members.length === 1 ? "person" : "people"} in this workspace. Owners and admins add teammates and set roles.`} />
      <ErrorNote message={formError} />
      {notice ? <p className="mb-3 text-sm text-[#4ade80]">{notice}</p> : null}
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {data.members.map((member) => (
            <li key={member.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold">{member.name}</p>
                <p className="text-xs text-[var(--muted)]">{member.email}</p>
              </div>
              {manage ? (
                <div className="flex items-center gap-2">
                  <Select
                    aria-label={`Role for ${member.name}`}
                    value={member.role}
                    onChange={(event) =>
                      void api(`/api/team/${member.id}`, { method: "PATCH", body: JSON.stringify({ role: event.target.value }) }).then(() => reload())
                    }
                  >
                    {choices.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </Select>
                  {member.userId !== user.id ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        if (!window.confirm(`Remove ${member.name} from this workspace?`)) return;
                        void api(`/api/team/${member.id}`, { method: "DELETE" })
                          .then(() => reload())
                          .catch((err: unknown) => setFormError(err instanceof Error ? err.message : "Could not remove"));
                      }}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
              ) : (
                <span className="text-sm font-semibold">{member.role}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {manage ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold">Add teammate</h2>
            <form className="mt-3 space-y-3" onSubmit={(event) => void add(event)}>
              <Field label="Name">
                <TextInput name="name" required />
              </Field>
              <Field label="Email">
                <TextInput name="email" type="email" required />
              </Field>
              <Field label="Permanent password" hint="At least 8 characters. This stays their password.">
                <TextInput name="password" type="text" minLength={8} required />
              </Field>
              <Field label="Role">
                <Select name="role" defaultValue="AGENT">
                  {choices.filter((item) => item !== "OWNER").map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                  {role === "OWNER" ? <option>OWNER</option> : null}
                </Select>
              </Field>
              <Button type="submit">Add to workspace</Button>
            </form>
          </Card>
          <Card>
            <h2 className="font-semibold">Invite with Google</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">They sign in with Google using this email and join this workspace. No password is needed.</p>
            <form className="mt-3 space-y-3" onSubmit={(event) => void inviteGoogle(event)}>
              <Field label="Google email">
                <TextInput name="email" type="email" required />
              </Field>
              <Field label="Role">
                <Select name="role" defaultValue="AGENT">
                  <option>AGENT</option>
                  <option>MANAGER</option>
                  <option>ADMIN</option>
                </Select>
              </Field>
              <Button type="submit" variant="gold">
                Invite with Google
              </Button>
            </form>
            {data.invites.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {data.invites.map((invite) => (
                  <li key={invite.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {invite.email} · {invite.role.toLowerCase()}
                    </span>
                    <button
                      className="font-semibold text-[#9f1239]"
                      onClick={() =>
                        void api(`/api/invites/${invite.id}`, { method: "DELETE" })
                          .then(() => reload())
                          .catch((err: unknown) => setFormError(err instanceof Error ? err.message : "Could not cancel the invite"))
                      }
                    >
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
