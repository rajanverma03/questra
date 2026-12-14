import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";

describe("Stage 1 Foundation Config & Dependencies", () => {
  it("loads environment configuration with safe defaults", () => {
    expect(env.PORT).toBe(4000);
    expect(env.APP_URL).toBe("http://localhost:5173");
    expect(env.API_URL).toBe("http://localhost:4000");
  });

  it("resolves Better Auth and Prisma adapter exports", () => {
    expect(typeof betterAuth).toBe("function");
    expect(typeof prismaAdapter).toBe("function");
    expect(typeof toNodeHandler).toBe("function");
    expect(typeof fromNodeHeaders).toBe("function");
  });
});
