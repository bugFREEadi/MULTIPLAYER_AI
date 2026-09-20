import { auth } from "@clerk/nextjs/server";
import SessionTypesClient from "./session-types-client";

export default async function SessionTypesPage() {
  await auth.protect();
  return <SessionTypesClient />;
}
