import type { Metadata } from "next";
import { SERVICE_AREA } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Locker Drop-Off Locations",
  description:
    `Drop your laundry in a Starex smart locker whenever it suits you — no waiting in for a driver. See which buildings have a locker bank in ${SERVICE_AREA} and how many doors are free right now. No minimum order on locker bookings.`,
  alternates: { canonical: "/lockers" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
