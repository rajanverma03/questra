import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { companiesRouter } from "../modules/companies/companies.routes.js";
import {
  companyCompetitionsRouter,
  publicCompetitionsRouter,
} from "../modules/competitions/competitions.routes.js";
import {
  adminGovernanceRouter,
  companyCancellationRouter,
  reportsRouter,
  supportTicketsRouter,
} from "../modules/governance/governance.routes.js";
import { companyJudgingRouter, judgeRouter } from "../modules/judging/judging.routes.js";
import {
  adminPayoutsRouter,
  companyPayoutsRouter,
  mePayoutsRouter,
} from "../modules/payouts/payouts.routes.js";
import {
  appealsRouter,
  companyResultsRouter,
  publicResultsRouter,
} from "../modules/results/results.routes.js";
import { submissionsRouter } from "../modules/submissions/submissions.routes.js";
import { teamsRouter } from "../modules/teams/teams.routes.js";
import { usersRouter } from "../modules/users/users.routes.js";

export const v1Router = Router();

v1Router.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "questra-api",
    version: "v1",
    timestamp: new Date().toISOString(),
  });
});

v1Router.use("/me/payouts", mePayoutsRouter);
v1Router.use("/me", usersRouter);
v1Router.use("/companies/:companyId/competitions/:competitionId", companyCancellationRouter);
v1Router.use("/companies/:companyId/competitions/:competitionId", companyPayoutsRouter);
v1Router.use("/companies/:companyId/competitions/:competitionId", companyJudgingRouter);
v1Router.use("/companies/:companyId/competitions/:competitionId", companyResultsRouter);
v1Router.use("/companies/:companyId/competitions", companyCompetitionsRouter);
v1Router.use("/companies", companiesRouter);
v1Router.use("/competitions", publicResultsRouter);
v1Router.use("/competitions", publicCompetitionsRouter);
v1Router.use("/teams", teamsRouter);
v1Router.use("/submissions", submissionsRouter);
v1Router.use("/judge", judgeRouter);
v1Router.use("/appeals", appealsRouter);
v1Router.use("/reports", reportsRouter);
v1Router.use("/support/tickets", supportTicketsRouter);
v1Router.use("/admin/governance", adminGovernanceRouter);
v1Router.use("/admin/payouts", adminPayoutsRouter);
v1Router.use("/admin", adminRouter);
