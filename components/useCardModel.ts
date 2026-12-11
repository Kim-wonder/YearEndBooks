"use client";
import { useMemo } from "react";
import { useApp } from "./AppProvider";
import { draftToCard } from "@/lib/canvas/model";

export function useCardModel() {
  const { draft, config, localImages } = useApp();
  return useMemo(() => draftToCard(draft, { coverPolicy: config.coverPolicy, localImages }), [draft, config.coverPolicy, localImages]);
}
