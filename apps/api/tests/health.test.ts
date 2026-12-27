import { describe, it, expect } from "vitest";
import request from "supertest";

import { app } from "../src/app";

describe("Health API", () => {
  it("should return a healthy response", async () => {
    // Act
    const response = await request(app)
      .get("/health");

    // Assert
    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      status: "ok",
      service: "pulseboard-api"
    });
  });
});