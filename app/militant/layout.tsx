import "../(public)/portail.css";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

// Espace militant : tout compte dont la session est valide en base.
export default async function MilitantLayout({ children }: { children: ReactNode }) {
  if (!(await getSession())) redirect("/login");
  return children;
}
