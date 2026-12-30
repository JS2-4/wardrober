"use client"

import { useCallback, useEffect, useState, type ReactNode, type SyntheticEvent } from "react"
import { HangerDrawing } from "@/components/icons"

/** A tile's picture: a hanger, breathing, till it's all here, and then it fades in. */
export function Arriving({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"coming" | "came" | "there">("coming")
  const all = (box: HTMLElement) => {
    const pictures = [...box.querySelectorAll("img")]
    return pictures.length > 0 && pictures.every((picture) => picture.complete)
  }
  // The browser may have it already, and then it's simply there.
  const drawn = useCallback((box: HTMLElement | null) => {
    if (box && all(box)) setState("there")
  }, [])
  const look = (event: SyntheticEvent<HTMLElement>) => {
    if (state === "coming" && all(event.currentTarget)) setState("came")
  }
  // If it never comes, whatever there is shows all the same.
  useEffect(() => {
    const enough = setTimeout(() => setState((now) => (now === "coming" ? "came" : now)), 12_000)
    return () => clearTimeout(enough)
  }, [])
  return (
    <>
      {state === "coming" && (
        <span className="absolute inset-0 flex items-center justify-center">
          <HangerDrawing className="breathe w-[22%]" />
        </span>
      )}
      <span
        ref={drawn}
        onLoadCapture={look}
        onErrorCapture={look}
        className={`absolute inset-0 duration-500 ease-out ${state === "there" ? "" : "transition-[opacity,scale] motion-reduce:transition-opacity"} ${
          state === "coming" ? "scale-[0.97] opacity-0" : ""
        }`}
      >
        {children}
      </span>
    </>
  )
}
