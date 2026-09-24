import { auth } from "@clerk/nextjs/server";
import SettingsClient from "./settings-client";

export default async function SettingsPage() {
  await auth.protect();
  return <SettingsClient />;
}
