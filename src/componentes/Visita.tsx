"use client";
import { useEffect } from "react";
import { contar } from "@/lib/navegador";

export function Visita() {
  useEffect(() => contar("visita"), []);
  return null;
}
