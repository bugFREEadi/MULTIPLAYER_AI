import { permanentRedirect } from "next/navigation";

/** Legacy Team settings → Organization settings (Part 2). */
export default function TeamPage() {
  permanentRedirect("/settings/organization");
}
