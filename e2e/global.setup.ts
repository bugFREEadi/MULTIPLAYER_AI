import { clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";

// Must be serial so CLERK_TESTING_TOKEN / CLERK_FAPI propagate to workers.
setup.describe.configure({ mode: "serial" });

setup("Clerk setup", async () => {
  await clerkSetup();
});
