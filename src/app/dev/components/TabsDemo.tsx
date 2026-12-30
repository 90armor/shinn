"use client";

import { useState } from "react";
import {
  BillIcon,
  ClockIcon,
  PaymentsIcon,
  UsersIcon,
} from "@/components/Icons";
import { Tabs } from "@/components/Tabs";

const TABS = [
  { id: "a", label: "Expenses", count: 3, icon: <BillIcon /> },
  { id: "b", label: "Members", count: 4, icon: <UsersIcon /> },
  { id: "c", label: "Payments", icon: <PaymentsIcon /> },
  { id: "d", label: "Activity", icon: <ClockIcon /> },
].map((tab) => ({ ...tab, panel: <p>{tab.label} panel</p> }));

/** Below md the tabs float at the bottom of the screen. */
export function TabsDemo() {
  const [open, setOpen] = useState("a");
  return (
    <Tabs label="Example tabs" tabs={TABS} open={open} onOpenChange={setOpen} />
  );
}
