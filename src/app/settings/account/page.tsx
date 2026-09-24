import { auth } from "@clerk/nextjs/server";
import AccountSettingsClient from "./account-client";

export default async function AccountSettingsPage() {
  await auth.protect();
  return <AccountSettingsClient />;
}
