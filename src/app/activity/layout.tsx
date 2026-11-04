import { auth } from "@clerk/nextjs/server";
import { AppShell } from "@/components/app-shell";

export default async function ActivityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await auth.protect();
  return <AppShell userId={userId}>{children}</AppShell>;
}
