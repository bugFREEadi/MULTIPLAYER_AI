import { auth } from "@clerk/nextjs/server";
import { isMockAiEnabled } from "@/lib/mock-ai";
import ToolsClient from "./tools-client";

export default async function ToolsPage() {
  await auth.protect();
  return <ToolsClient mockAiEnabled={isMockAiEnabled()} />;
}
