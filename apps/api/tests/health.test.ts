import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("GET /api/v1/health", () => {
  it("returns 200 OK with service metadata", async () => {
    const app = createApp();
    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.service).toBe("questra-api");
    expect(res.body.version).toBe("v1");
    expect(res.headers["x-request-id"]).toBeDefined();
  });
});
