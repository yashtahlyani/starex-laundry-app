"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Shirt, ShoppingBag, Phone, RefreshCw, AlertTriangle, Lock, Check, Wrench, X,
} from "lucide-react";

/**
 * The driver's run board for one locker bank.
 *
 * Designed for a phone held in one hand in a lobby, with a bag in the other.
 * Big tap targets, one screen per bank, and the code he needs rendered large
 * enough to read at arm's length while typing it into a keypad.
 *
 * WHY EVERY TRANSITION IS A BUTTON. The lock has no wiring and no radio, so it
 * can never tell us a door was opened. Nothing here can be inferred — the
 * driver tapping is the only signal the system will ever get. That makes these
 * taps load-bearing rather than convenient, which is why "Free it" exists on
 * every occupied door: the board will drift, and a board nobody can correct
 * decays into a bank where the software thinks every door is busy and every
 * resident finds them locked.
 *
 * WHAT COSTS MONEY. "Put laundry in a locker" spends a credit (~$0.26) because
 * it generates a new NetCode. Everything else here is free — "I have the bag"
 * is the Master code, which is the driver's own and is deliberately nowhere in
 * this codebase, and "Resend code" reads the stored code rather than asking
 * Codelocks again. The buttons say so, because a driver who does not know
 * which taps cost money will avoid all of them.
 */

type Order = {
  id: string; code: string; customer_name: string; phone: string;
  service: string; status: string; price: number | null; created_at: string;
  locker_compartment_id: string | null;
};

type Door = {
  id: string; label: string; kind: "hanging" | "bag"; state: string;
  installed: boolean; hasRandomId: boolean; order: Order | null;
};

type Board = {
  site: { slug: string; building: string; address: string; city: string; accessNote: string | null; active?: boolean };
  doors: Door[];
  awaitingReturn: Order[];
  credits: number | null;
  codelocksConfigured: boolean;
};

const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

export default function LockerRunBoard({ slug }: { slug: string }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  /** A code just generated, shown big until he dismisses it. */
  const [showCode, setShowCode] = useState<{ compartment: string; code: string; name: string } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`/api/lockers/${encodeURIComponent(slug)}/board`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Could not load the board");
      setBoard(d);
    } catch (e: any) {
      setError(e.message);
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  async function act(orderCode: string, action: string, key: string, size?: string) {
    setBusy(key);
    setFlash(null);
    try {
      const r = await fetch(`/api/lockers/orders/${encodeURIComponent(orderCode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, size }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "That did not work");

      // A freshly generated code is the one thing he must not miss, so it
      // takes over the screen rather than joining the flash messages.
      if (d.code) {
        setShowCode({
          compartment: d.compartment,
          code: d.code,
          name: firstName(board?.awaitingReturn.find(o => o.code === orderCode)?.customer_name ?? "the customer"),
        });
      } else {
        setFlash({ text: d.message ?? "Done.", tone: "ok" });
      }
      await load();
    } catch (e: any) {
      setFlash({ text: e.message, tone: "bad" });
    } finally {
      setBusy(null);
    }
  }

  async function setDoorState(doorId: string, state: "free" | "out_of_service", key: string) {
    setBusy(key);
    setFlash(null);
    try {
      const r = await fetch(`/api/lockers/compartments/${doorId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state, reason: "Set from the run board" }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "That did not work");
      setFlash({ text: d.message ?? "Done.", tone: "ok" });
      await load();
    } catch (e: any) {
      setFlash({ text: e.message, tone: "bad" });
    } finally {
      setBusy(null);
    }
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <p className="font-semibold text-red-800">{error}</p>
        <button onClick={load} className="mt-3 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">
          Try again
        </button>
      </div>
    );
  }
  if (!board) {
    return <div className="rounded-2xl border border-gray-100 bg-white p-6 text-gray-400">Loading the bank…</div>;
  }

  const lowCredits = board.codelocksConfigured && board.credits != null && board.credits < 20;
  const uninstalled = board.doors.filter(d => !d.installed || (board.codelocksConfigured && !d.hasRandomId));

  return (
    <div className="space-y-5">
      {/* Every button here works on a bank that is not switched on, which is
          the point - it is how the round gets walked before the sign goes up.
          But that makes this screen indistinguishable from a live one, so it
          says which it is. */}
      {board.site.active === false && (
        <div className="rounded-2xl bg-gray-900 px-4 py-3 text-center text-sm font-semibold text-white">
          Preview &mdash; {board.site.building} is not live. Residents cannot book here.
        </div>
      )}

      {/* ── The big code takeover ─────────────────────────────────────────── */}
      {showCode && (
        <div className="rounded-2xl border-2 border-brand bg-white p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Lock it with this</p>
          <p className="mt-1 text-5xl font-bold leading-none text-gray-900">{showCode.compartment}</p>
          <p className="mt-6 text-4xl font-bold tracking-[0.2em] text-brand">
            {showCode.code.split("").join(" ")}
          </p>
          <p className="mt-5 text-sm leading-relaxed text-gray-600">
            Put the laundry in <strong>{showCode.compartment}</strong>, shut the door, and type this code to lock it.<br />
            {showCode.name} has been sent the same code by WhatsApp and email.
          </p>
          <button
            onClick={() => setShowCode(null)}
            className="mt-5 w-full rounded-xl bg-gray-900 px-4 py-3 font-semibold text-white"
          >
            Done
          </button>
        </div>
      )}

      {/* ── Warnings that change what he should do ────────────────────────── */}
      {lowCredits && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <p className="text-sm leading-relaxed text-amber-900">
            <strong>Only {board.credits} locker credits left.</strong> When these run out, no code
            can be issued in any building — nobody can drop off or collect anywhere. Top up today.
          </p>
        </div>
      )}
      {!board.codelocksConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-gray-500" />
          <p className="text-sm leading-relaxed text-gray-700">
            <strong>Test mode.</strong> No Codelocks key is set, so codes generated here open nothing.
            The journey works end to end; the locks do not.
          </p>
        </div>
      )}
      {uninstalled.length > 0 && board.codelocksConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
          <p className="text-sm leading-relaxed text-red-900">
            <strong>{uninstalled.map(d => d.label).join(", ")} not fully installed.</strong> A door with no
            random ID will accept another lock&rsquo;s codes — a code for one door can open another.
            Do not load these until the lock has been initialised.
          </p>
        </div>
      )}

      {flash && (
        <div className={`flex items-start gap-3 rounded-2xl border p-4 ${
          flash.tone === "ok" ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
          {flash.tone === "ok"
            ? <Check size={18} className="mt-0.5 shrink-0 text-green-600" />
            : <X size={18} className="mt-0.5 shrink-0 text-red-600" />}
          <p className={`text-sm leading-relaxed ${flash.tone === "ok" ? "text-green-900" : "text-red-900"}`}>
            {flash.text}
          </p>
        </div>
      )}

      {/* ── Laundry at the shop, owed a locker ────────────────────────────── */}
      {board.awaitingReturn.length > 0 && (
        <section className="rounded-2xl border border-gray-100 bg-white p-5">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">
            To drop back here ({board.awaitingReturn.length})
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-gray-400">
            These are at the shop and hold no door. Loading one generates a new code and costs a credit.
          </p>
          <div className="mt-4 space-y-3">
            {board.awaitingReturn.map(o => (
              <div key={o.id} className="rounded-xl border border-gray-100 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-900">{o.code}</p>
                    <p className="text-sm text-gray-500">
                      {firstName(o.customer_name)} · {o.service} · {o.status.replace(/_/g, " ")}
                    </p>
                  </div>
                  <a href={`tel:${o.phone}`} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700">
                    <Phone size={14} /> Call
                  </a>
                </div>
                <button
                  disabled={busy === `ret-${o.id}`}
                  onClick={() => act(o.code, "return", `ret-${o.id}`)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-50"
                >
                  <Lock size={16} />
                  {busy === `ret-${o.id}` ? "Getting a code…" : "Put laundry in a locker · 1 credit"}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── The doors ─────────────────────────────────────────────────────── */}
      <section className="rounded-2xl border border-gray-100 bg-white p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">
            Doors ({board.doors.filter(d => d.state === "free").length} free of {board.doors.length})
          </h2>
          <button onClick={load} className="flex items-center gap-1.5 text-xs font-semibold text-gray-400">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {board.doors.map(door => (
            <DoorRow
              key={door.id}
              door={door}
              busy={busy}
              onAct={act}
              onSetState={setDoorState}
            />
          ))}
          {board.doors.length === 0 && (
            <p className="py-6 text-center text-sm text-gray-400">
              No doors recorded for this bank yet.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function DoorRow({ door, busy, onAct, onSetState }: {
  door: Door;
  busy: string | null;
  onAct: (orderCode: string, action: string, key: string) => void;
  onSetState: (doorId: string, state: "free" | "out_of_service", key: string) => void;
}) {
  const Icon = door.kind === "hanging" ? Shirt : ShoppingBag;
  const tone = {
    free:             { chip: "bg-green-50 text-green-700",  label: "Free" },
    awaiting_dropoff: { chip: "bg-amber-50 text-amber-700",  label: "Waiting for her bag" },
    holds_dirty:      { chip: "bg-amber-50 text-amber-700",  label: "Holding dirty laundry" },
    awaiting_pickup:  { chip: "bg-blue-50 text-blue-700",    label: "Clean, waiting for her" },
    out_of_service:   { chip: "bg-gray-100 text-gray-500",   label: "Out of service" },
  }[door.state] ?? { chip: "bg-gray-100 text-gray-500", label: door.state };

  const o = door.order;

  return (
    <div className="rounded-xl border border-gray-100 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Icon size={18} className="text-gray-400" />
          <div>
            <p className="text-lg font-bold leading-tight text-gray-900">{door.label}</p>
            <p className="text-xs text-gray-400">{door.kind === "hanging" ? "Hanging bay" : "Bag cubby"}</p>
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${tone.chip}`}>{tone.label}</span>
      </div>

      {o && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
          <p className="text-sm text-gray-600">
            <strong className="text-gray-900">{o.code}</strong> · {firstName(o.customer_name)}
          </p>
          <a href={`tel:${o.phone}`} className="flex items-center gap-1.5 text-sm font-semibold text-gray-500">
            <Phone size={13} /> Call
          </a>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {/* She has dropped off and he is taking the bag. Master code — free. */}
        {o && (door.state === "awaiting_dropoff" || door.state === "holds_dirty") && (
          <button
            disabled={busy === `col-${door.id}`}
            onClick={() => onAct(o.code, "collect", `col-${door.id}`)}
            className="flex-1 rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy === `col-${door.id}` ? "…" : "I have the bag · Master code"}
          </button>
        )}

        {/* Her laundry is in there and she has taken it. */}
        {o && door.state === "awaiting_pickup" && (
          <button
            disabled={busy === `done-${door.id}`}
            onClick={() => onAct(o.code, "collected", `done-${door.id}`)}
            className="flex-1 rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy === `done-${door.id}` ? "…" : "She has collected it"}
          </button>
        )}

        {o && (
          <button
            disabled={busy === `re-${door.id}`}
            onClick={() => onAct(o.code, "resend", `re-${door.id}`)}
            className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700 disabled:opacity-50"
          >
            {busy === `re-${door.id}` ? "…" : "Resend code · free"}
          </button>
        )}

        {door.state !== "free" && door.state !== "out_of_service" && (
          <button
            disabled={busy === `free-${door.id}`}
            onClick={() => onSetState(door.id, "free", `free-${door.id}`)}
            className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-500 disabled:opacity-50"
          >
            Free it
          </button>
        )}

        {door.state === "free" && (
          <button
            disabled={busy === `oos-${door.id}`}
            onClick={() => onSetState(door.id, "out_of_service", `oos-${door.id}`)}
            className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-500 disabled:opacity-50"
          >
            <Wrench size={14} /> Out of service
          </button>
        )}

        {door.state === "out_of_service" && (
          <button
            disabled={busy === `back-${door.id}`}
            onClick={() => onSetState(door.id, "free", `back-${door.id}`)}
            className="flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700 disabled:opacity-50"
          >
            Back in service
          </button>
        )}
      </div>
    </div>
  );
}
