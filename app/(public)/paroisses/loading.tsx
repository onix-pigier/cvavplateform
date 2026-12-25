import { DirectorySkeleton } from "@/components/Skeleton";
import { PortalHeader } from "@/components/portal";

export default function Loading() {
  return <div className="portail min-h-screen"><PortalHeader current="paroisses" /><main><DirectorySkeleton /></main></div>;
}
