import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import {
  managerNodeCompleted,
  scheduledBudgetChecks,
  scheduledControlExpiry,
  scheduledHandoffs,
  scheduledMemoryExtraction,
} from "@/inngest/functions";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    scheduledHandoffs,
    scheduledControlExpiry,
    scheduledBudgetChecks,
    scheduledMemoryExtraction,
    managerNodeCompleted,
  ],
});
