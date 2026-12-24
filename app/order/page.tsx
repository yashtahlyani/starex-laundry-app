"use client";

import { useState, useEffect } from "react";
import { Package, Search, CheckCircle, Truck, Clock, MapPin, CreditCard } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import IssueReportForm from "@/components/IssueReportForm";
import PayNowCard from "@/components/PayNowCard";
import RatingCard from "@/components/RatingCard";
import CancelOrderCard from "@/components/CancelOrderCard";
import { getSupabaseBrowser } from "@/lib/supabaseClient";
import { CUSTOMER_CANCELLABLE_STATUSES } from "@/lib/cancellation";
import { orderCodeColor } from "@/lib/orderCode";
import { calculateHst, PHONE } from "@/lib/pricing";

type StatusEvent = { status: string; note?: string | null; time?: string; created_at?: string; label?: string };
type Order = {
  id: string;
  code: string;
  service: string;
  service_title: string;
  status: string;
  address: string;
  date: string;
  time_slot: string;
  created_at: string;
  status_history: StatusEvent[];
  user_id?: string | null;
  payment_status?: "unpaid" | "paid" | null;
  price?: number | null;
  rating?: number | null;
};

// Reordered per client request (2026-08-16): Confirmed now happens after
// Picked Up — it's the quality-check step, done once the order is actually
// in hand, not a pre-pickup formality.
const STAGES = ["placed", "picked_up", "confirmed", "ready_for_delivery", "delivered"];

const STAGE_META: Record<string, { label: string; desc: string; icon: React.ElementType; color: string }> = {
  placed:              { label: "Order placed",       desc: "Your order is placed — we'll see you at pickup.", icon: Clock,       color: "#B30F14" },
  picked_up:           { label: "Picked up",           desc: "Our driver has collected your laundry. Not yet verified — we'll confirm once it's received.", icon: Truck, color: "#C08A00" },
  confirmed:           { label: "Confirmed",           desc: "We've received and verified your order — cleaning is underway.", icon: CheckCircle, color: "#B30F14" },
  ready_for_delivery:  { label: "Ready for delivery",  desc: "Your order is ready! Please complete payment so we can schedule delivery.", icon: Truck,       color: "#B30F14" },
  delivered:           { label: "Delivered",           desc: "Your laundry has been delivered. Enjoy!",        icon: CheckCircle, color: "#B30F14" },
  cancelled:           { label: "Cancelled",           desc: "This order has been cancelled.",                 icon: Package,     color: "#DC2626" },
};

function OrderTracker() {
  const searchParams = useSearchParams();
  const [code,    setCode]    = useState(searchParams.get("code") ?? "");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [order,   setOrder]   = useState<Order | null>(null);
  /**
   * The door and code for a locker order.
   *
   * This page is where she finds them again, and that is the point: she will
   * close the booking tab long before she actually walks down to the bank.
   * The API reads the stored code rather than asking Codelocks, so refreshing
   * this page costs nothing.
   */
  const [locker, setLocker] = useState<{
    building: string; compartment: string | null; code: string | null;
    validUntil: string; purpose: "dropoff" | "pickup"; stub: boolean;
  } | null>(null);
  const [justPaid, setJustPaid] = useState(false);
  // Only decides whether a guest must confirm the order email before
  // cancelling — the server makes the same check independently.
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    getSupabaseBrowser().auth.getUser()
      .then(({ data: { user } }) => setUserId(user?.id ?? null))
      .catch(() => setUserId(null));
  }, []);

  useEffect(() => {
    const c = searchParams.get("code");
    if (c) { setCode(c); fetchOrder(c); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchOrder(trackCode: string) {
    if (!trackCode.trim()) return;
    setLoading(true); setError(null); setOrder(null); setLocker(null);
    try {
      const res  = await fetch(`/api/orders/${encodeURIComponent(trackCode.trim().toUpperCase())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Order not found");
      setOrder(data.order);
      setLocker(data.locker ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  // Used right after a payment succeeds — merges the fresh status/payment
  // fields into state without clearing `order` first, so PayNowCard's own
  // "Payment received" success card stays visible instead of flickering out
  // while the rest of the page (status badge, timeline) catches up.
  async function refreshOrderSilently(trackCode: string) {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(trackCode.trim().toUpperCase())}`);
      const data = await res.json();
      if (res.ok) { setOrder(data.order); setLocker(data.locker ?? null); }
    } catch {}
  }

  const currentStageIndex = order ? STAGES.indexOf(order.status) : -1;
  const meta = order ? STAGE_META[order.status] : null;
  const events: StatusEvent[] = order?.status_history ?? [];

  return (
    <div className="min-h-screen bg-[#FFFFFF] pt-20">
      <div className="mx-auto max-w-2xl px-4 sm:px-6 py-14">
        <div className="text-center mb-10">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-mint/10 mb-4">
            <Package size={26} className="text-[#B30F14]" />
          </div>
          <h1 className="text-3xl font-bold text-[#161616] font-heading">Track Your Order</h1>
          <p className="text-[#6B6B6B] mt-2 text-sm font-body">Enter your order code from your confirmation.</p>
        </div>

        {/* Search */}
        <div className="bg-white rounded-2xl border border-[#161616]/8 shadow-sm p-2 flex gap-2 mb-8">
          <input
            className="flex-1 px-4 py-2.5 text-sm bg-transparent outline-none text-[#161616] placeholder:text-[#8C8C8C] font-body"
            placeholder="Order code — e.g. STX-482913 or DTX-482913"
            value={code}
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => e.key === "Enter" && fetchOrder(code)}
          />
          <button className="btn-primary px-5 py-2.5 text-sm shrink-0 disabled:opacity-40"
            onClick={() => fetchOrder(code)} disabled={loading || !code.trim()}>
            {loading
              ? <span className="h-4 w-4 rounded-full border-2 border-[#FFFFFF]/30 border-t-[#FFFFFF] animate-spin" />
              : <><Search size={15} /> Track</>}
          </button>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-100 px-5 py-4 text-sm text-red-700 mb-6 font-body">
            {error} — double-check your order code and try again.
          </div>
        )}

        {order && (
          <div className="space-y-5">
            {/* Status hero card */}
            <div className="card rounded-3xl p-6">
              <div className="flex items-start justify-between gap-4 mb-5">
                <div>
                  <p className="text-xs text-[#8C8C8C] font-medium mb-1 font-body">Order</p>
                  <p className="font-mono font-bold text-xl" style={{ color: orderCodeColor(order.code).text }}>{order.code}</p>
                </div>
                {meta && (
                  <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 bg-[#161616]/5 border border-[#161616]/10 text-xs font-semibold font-body"
                    style={{ color: meta.color }}>
                    <meta.icon size={13} />
                    {meta.label}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm mb-6">
                <div className="bg-[#161616]/4 rounded-xl p-3 border border-[#161616]/8">
                  <p className="text-xs text-[#8C8C8C] mb-1 font-body">Service</p>
                  <p className="font-semibold text-[#161616] font-heading">{order.service_title || order.service}</p>
                </div>
                <div className="bg-[#161616]/4 rounded-xl p-3 border border-[#161616]/8">
                  <p className="text-xs text-[#8C8C8C] mb-1 font-body">Pickup date</p>
                  <p className="font-semibold text-[#161616] font-heading">{order.date}</p>
                </div>
                <div className="bg-[#161616]/4 rounded-xl p-3 border border-[#161616]/8 col-span-2">
                  <p className="text-xs text-[#8C8C8C] mb-1 flex items-center gap-1 font-body"><MapPin size={11} /> Address</p>
                  <p className="font-semibold text-[#161616] text-sm font-heading">{order.address}</p>
                </div>
                {order.status !== "cancelled" && order.price != null && order.price > 0 && (
                  <div className="bg-[#161616]/4 rounded-xl p-3 border border-[#161616]/8 col-span-2 flex items-center gap-2">
                    <CreditCard size={13} className={order.payment_status === "paid" ? "text-[#15803D]" : "text-[#B45309]"} />
                    <p className="text-sm font-semibold font-heading" style={{ color: order.payment_status === "paid" ? "#15803D" : "#B45309" }}>
                      {order.payment_status === "paid" ? "Payment received" : `Payment due — $${calculateHst(Number(order.price)).total.toFixed(2)} (incl. HST)`}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Cancelling is only offered while the order can still actually
                be cancelled — once it has been picked up the garments are
                with us, which is a phone call, not a button. */}
            {CUSTOMER_CANCELLABLE_STATUSES.includes(order.status) && (
              <CancelOrderCard
                orderCode={order.code}
                date={order.date}
                timeSlot={order.time_slot}
                isSignedInOwner={!!userId && !!order.user_id && userId === order.user_id}
                // Flip the page over immediately rather than waiting on the
                // refetch — the customer has just confirmed something
                // irreversible and shouldn't watch an unchanged screen while
                // a request completes. The refresh then brings the real
                // status_history in behind it.
                onCancelled={() => {
                  setOrder(prev => (prev ? { ...prev, status: "cancelled" } : prev));
                  refreshOrderSilently(order.code);
                }}
              />
            )}

            {/* ══ HER DOOR AND CODE ══════════════════════════════════════
                Leads the page for a locker order, above everything else. She
                opened this to answer one of two questions — "which locker?"
                and "what was the code?" — and anything above it is in the way.

                The instruction flips with the leg, and getting it backwards is
                the most expensive copy mistake in the product. In NetCode
                Public the same digits lock and unlock, so on the way in the
                door is ALREADY OPEN and her code locks it; on the way back the
                driver has locked it and her code opens it. ══ */}
            {locker && locker.code && order.status !== "cancelled" && (
              <div className="card rounded-2xl p-6 border-2 border-brand text-center">
                <p className="text-xs font-body text-[#999]">{locker.building}</p>
                <p className="text-4xl font-bold font-heading text-[#161616] leading-none mt-1">
                  {locker.compartment ?? "—"}
                </p>
                <p className="text-xs font-body text-[#999] mt-1">your locker</p>

                <p className="text-3xl font-bold font-heading text-brand tracking-[0.18em] mt-5">
                  {locker.code.split("").join(" ")}
                </p>
                <p className="text-xs font-body text-[#999] mt-1">your code</p>

                <div className="bg-[#F7F7F7] rounded-xl p-4 mt-5 text-left">
                  <p className="text-sm font-bold font-heading text-[#161616]">
                    {locker.purpose === "dropoff"
                      ? "The door is already open"
                      : "Your laundry is waiting"}
                  </p>
                  <p className="text-sm font-body text-[#6B6B6B] mt-1.5 leading-relaxed">
                    {locker.purpose === "dropoff"
                      ? <>Put your bag in {locker.compartment}, close the door, then type your code to lock it. It reopens this door if you need to add something before we collect — and when your laundry is back we&rsquo;ll send a new code and locker number.</>
                      : <>Go to {locker.compartment} and type your code to open it. This may not be the locker you dropped off at, so check the number.</>}
                  </p>
                </div>

                <p className="text-xs font-body text-[#999] mt-4">
                  Works until {new Date(locker.validUntil).toLocaleString("en-CA", {
                    timeZone: "America/Toronto", weekday: "short", hour: "numeric", minute: "2-digit",
                  })}
                </p>
                {locker.stub && (
                  <p className="text-xs font-bold font-heading text-brand bg-[#FFF1F1] rounded-lg px-3 py-2 mt-3">
                    TEST CODE — this opens nothing.
                  </p>
                )}
              </div>
            )}

            {order.status === "cancelled" && (
              <div className="card rounded-2xl p-5 border border-[#FCA5A5] bg-[#FEF2F2]">
                <p className="text-sm font-bold font-heading text-[#991B1B]">This pickup is cancelled</p>
                <p className="text-xs text-[#991B1B] font-body mt-1 leading-relaxed">
                  Nothing further is needed from you. If this was a mistake, call us on {PHONE} and
                  we&apos;ll rebook you — or just place a new order.
                </p>
              </div>
            )}

            {/* Pay Now sits right after the status summary, before the stage
                timeline — a customer with money due shouldn't have to scroll
                past the whole 5-stage progress list to find the pay button. */}
            {order.status !== "cancelled" && (order.payment_status !== "paid" || justPaid) && order.price != null && order.price > 0 && (
              <PayNowCard
                orderCode={order.code}
                amountCad={order.price}
                onPaid={() => { setJustPaid(true); refreshOrderSilently(order.code); }}
              />
            )}

            {/* Progress timeline */}
            {order.status !== "cancelled" && (
              <div className="card rounded-3xl p-6">
                <div className="space-y-1">
                  {STAGES.map((stage, i) => {
                    const done   = i <= currentStageIndex;
                    const active = i === currentStageIndex;
                    const sm     = STAGE_META[stage];
                    const Icon   = sm?.icon ?? Package;
                    return (
                      <div key={stage} className="flex gap-4">
                        <div className="flex flex-col items-center">
                          <div className={`h-8 w-8 rounded-full border-2 flex items-center justify-center transition-all ${
                            done
                              ? active ? "bg-mint border-mint shadow-[0_0_12px_rgba(184,50,79,0.4)]" : "bg-mint/30 border-mint/40"
                              : "bg-[#161616]/5 border-[#161616]/15"
                          }`}>
                            <Icon size={14} className={done ? "text-[#FFFFFF]" : "text-[#161616]/25"} />
                          </div>
                          {i < STAGES.length - 1 && (
                            <div className={`w-0.5 h-6 mt-1 ${i < currentStageIndex ? "bg-mint/40" : "bg-[#161616]/8"}`} />
                          )}
                        </div>
                        <div className="pb-6 flex-1">
                          <p className={`text-sm font-semibold font-heading ${done ? (active ? "text-[#B30F14]" : "text-[#161616]/60") : "text-[#161616]/25"}`}>
                            {sm?.label ?? stage}
                          </p>
                          {active && <p className="text-xs text-[#8C8C8C] mt-0.5 font-body">{sm?.desc}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {order.status === "delivered" && (
              <RatingCard
                orderCode={order.code}
                currentRating={order.rating ?? null}
                onRated={(rating) => setOrder(prev => prev ? { ...prev, rating } : prev)}
              />
            )}

            {/* Event history from status_history jsonb */}
            {events.length > 0 && (
              <div className="card rounded-2xl p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8C8C8C] mb-4 font-body">Activity Log</p>
                <ul className="space-y-3">
                  {[...events].reverse().map((ev, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <div className="h-6 w-6 rounded-full bg-mint/10 flex items-center justify-center mt-0.5 shrink-0">
                        <CheckCircle size={12} className="text-[#B30F14]" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#161616] font-heading">
                          {STAGE_META[ev.status]?.label ?? ev.status}
                        </p>
                        {ev.note && <p className="text-xs text-[#8C8C8C] font-body">{ev.note}</p>}
                        {(ev.time || ev.created_at) && (
                          <p className="text-xs text-[#8C8C8C] mt-0.5 font-body">
                            {new Date(ev.time || ev.created_at!).toLocaleString("en-CA", {
                              month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
                            })}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <IssueReportForm orderCode={order.code} />

            <p className="text-center text-xs text-[#8C8C8C] font-body">
              Questions? Email us at{" "}
              <a href="mailto:sushil.starex@gmail.com" className="text-[#B30F14] underline">sushil.starex@gmail.com</a>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OrderTrackingPage() {
  return (
    <Suspense>
      <OrderTracker />
    </Suspense>
  );
}
