import { requireLocal } from "./db-target.mjs";

requireLocal(process.argv[1] || "database script");
