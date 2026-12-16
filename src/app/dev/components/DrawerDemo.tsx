"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Drawer } from "@/components/Drawer";

export function DrawerDemo() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open drawer</Button>
      <Drawer open={open} onClose={() => setOpen(false)} label="Example drawer">
        <p className="text-muted">
          Press Esc, the Close button or the backdrop to dismiss. Focus stays
          inside while it is open.
        </p>
      </Drawer>
    </div>
  );
}
