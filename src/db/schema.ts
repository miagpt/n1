import { pgTable, text, jsonb } from "drizzle-orm/pg-core";
import type { Project } from "../plan";
export const plans = pgTable("scopecut_plans", {
  owner: text("owner").primaryKey(),
  project: jsonb("project").$type<Project>().notNull(),
});
