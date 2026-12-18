"use client"

import { useState } from "react"
import { BellRing } from "lucide-react"
import { ZoneAlertModal, type ZonePresetInput } from "@/components/mapa/zone-alert-modal"

export function SituacionSubscribeTrigger({ zone }: { zone: ZonePresetInput }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 sm:text-sm"
      >
        <BellRing className="size-4 shrink-0" />
        <span>Recibir alertas de esta región</span>
      </button>
      <ZoneAlertModal open={open} onClose={() => setOpen(false)} initialZone={zone} />
    </>
  )
}
