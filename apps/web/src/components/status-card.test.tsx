import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { StatusCard } from "./status-card";

describe("StatusCard", () => {
  it("shows Offline when online is false", () => {
    // Arrange + Act
    render(
      <StatusCard title="API" online={false} />
    );

    // Assert
    expect(
      screen.getByText("Offline")
    ).toBeDefined();
  });
});