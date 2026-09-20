import { auth } from "@clerk/nextjs/server";
import TeamClient from "./team-client";

export default async function TeamPage() {
  await auth.protect();
  return <TeamClient />;
}
