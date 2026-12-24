import type { Metadata } from "next";
import { SERVICE_AREA } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Locker Drop-Off Locations",
  description:
    // Static metadata cannot read the banks, and this page lists all of them,
    // so it says "at most locations" rather than making a blanket promise the
    // retail hosts may not have agreed to. Each building page states its own
    // position exactly, from its own waive_minimum.
    `Drop your laundry in a Starex smart locker whenever it suits you — no waiting in for a driver. See which buildings have a locker bank in ${SERVICE_AREA} and how many doors are free right now. No minimum order at most locations.`,
  alternates: { canonical: "/lockers" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
