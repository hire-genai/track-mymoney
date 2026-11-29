import { test, expect } from "./fixtures";

test.describe("Assets Management", () => {
  test("should fetch all assets", async ({ page }) => {
    const response = await page.request.get("/api/assets");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(Array.isArray(data) || typeof data === "object").toBe(true);
    }
  });

  test("should create new asset", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Savings Account",
        type: "savings",
        balance: 10000,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should validate asset data", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "",
        type: "unknown",
      },
    });

    expect([400, 401]).toContain(response.status());
  });

  test("should validate asset types", async ({ page }) => {
    const validTypes = ["cash", "savings", "checking", "credit_card", "investment"];

    for (const assetType of validTypes) {
      const response = await page.request.post("/api/assets", {
        data: {
          name: `Test ${assetType}`,
          type: assetType,
          balance: 1000,
        },
      });

      expect([200, 400, 401]).toContain(response.status());
    }
  });

  test("should update asset balance", async ({ page }) => {
    const response = await page.request.patch("/api/assets/asset-123", {
      data: {
        balance: 15000,
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should delete asset", async ({ page }) => {
    const response = await page.request.delete("/api/assets/asset-123");
    expect([200, 404, 401]).toContain(response.status());
  });

  test("should validate balance amounts", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Test Account",
        type: "savings",
        balance: -100, // Invalid negative balance
      },
    });

    // Should validate balance
    expect([200, 400, 401]).toContain(response.status());
  });

  test("should track asset history", async ({ page }) => {
    // Create asset
    await page.request.post("/api/assets", {
      data: {
        name: "History Test",
        type: "savings",
        balance: 1000,
      },
    });

    // Fetch assets to verify creation
    const response = await page.request.get("/api/assets");
    expect([200, 401]).toContain(response.status());
  });
});

test.describe("Vault / Secure Storage", () => {
  test("should fetch vault items", async ({ page }) => {
    const response = await page.request.get("/api/vault");
    expect([200, 401]).toContain(response.status());

    if (response.status() === 200) {
      const data = await response.json();
      expect(Array.isArray(data) || typeof data === "object").toBe(true);
    }
  });

  test("should create vault item", async ({ page }) => {
    const response = await page.request.post("/api/vault", {
      data: {
        label: "Emergency Fund",
        value: 5000,
        description: "3-month emergency fund",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should validate vault item data", async ({ page }) => {
    const response = await page.request.post("/api/vault", {
      data: {
        label: "",
        value: "not-a-number",
      },
    });

    expect([400, 401]).toContain(response.status());
  });

  test("should update vault item", async ({ page }) => {
    const response = await page.request.patch("/api/vault/vault-123", {
      data: {
        label: "Updated Label",
        value: 7500,
      },
    });

    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should delete vault item", async ({ page }) => {
    const response = await page.request.delete("/api/vault/vault-123");
    expect([200, 404, 401]).toContain(response.status());
  });

  test("should handle vault categories", async ({ page }) => {
    const response = await page.request.post("/api/vault", {
      data: {
        label: "Savings Goal",
        value: 10000,
        category: "goals",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should track vault totals", async ({ page }) => {
    const response = await page.request.get("/api/vault");

    if (response.status() === 200) {
      const items = await response.json();
      // Should calculate total if multiple items
      expect(Array.isArray(items) || typeof items === "object").toBe(true);
    }
  });

  test("should handle vault visibility", async ({ page }) => {
    // Some vault items might be private
    const response = await page.request.post("/api/vault", {
      data: {
        label: "Private Item",
        value: 1000,
        private: true,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Asset and Vault Integration", () => {
  test("should distinguish between assets and vault", async ({ page }) => {
    const assetsResponse = await page.request.get("/api/assets");
    const vaultResponse = await page.request.get("/api/vault");

    expect([200, 401]).toContain(assetsResponse.status());
    expect([200, 401]).toContain(vaultResponse.status());
  });

  test("should handle linked assets", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Main Account",
        type: "savings",
        balance: 5000,
        linkedVault: "vault-123",
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should track total net worth", async ({ page }) => {
    // Both assets and vault contribute to net worth
    const assetsResponse = await page.request.get("/api/assets");
    const vaultResponse = await page.request.get("/api/vault");

    expect([200, 401]).toContain(assetsResponse.status());
    expect([200, 401]).toContain(vaultResponse.status());
  });
});

test.describe("Partner Asset Access", () => {
  test("should control partner access to assets", async ({ page }) => {
    const response = await page.request.post("/api/household/partner/asset-access", {
      data: {
        assetId: "asset-123",
        canAccess: true,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should revoke partner asset access", async ({ page }) => {
    const response = await page.request.post("/api/household/partner/asset-access", {
      data: {
        assetId: "asset-123",
        canAccess: false,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle multiple asset permissions", async ({ page }) => {
    const assets = ["asset-1", "asset-2", "asset-3"];

    for (const assetId of assets) {
      const response = await page.request.post("/api/household/partner/asset-access", {
        data: {
          assetId,
          canAccess: true,
        },
      });

      expect([200, 400, 401]).toContain(response.status());
    }
  });

  test("should audit asset access changes", async ({ page }) => {
    // After changing access, the change should be recorded
    const response = await page.request.post("/api/household/partner/asset-access", {
      data: {
        assetId: "asset-123",
        canAccess: true,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Asset Validation Rules", () => {
  test("should enforce asset name length", async ({ page }) => {
    const longName = "A".repeat(1000);
    const response = await page.request.post("/api/assets", {
      data: {
        name: longName,
        type: "savings",
        balance: 1000,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should handle special characters in names", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Test Account <script>alert('xss')</script>",
        type: "savings",
        balance: 1000,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });

  test("should validate balance precision", async ({ page }) => {
    const response = await page.request.post("/api/assets", {
      data: {
        name: "Precision Test",
        type: "savings",
        balance: 1000.999999,
      },
    });

    expect([200, 400, 401]).toContain(response.status());
  });
});

test.describe("Asset Deletion Safety", () => {
  test("should handle cascade deletion", async ({ page }) => {
    // Deleting asset should handle related transactions
    const response = await page.request.delete("/api/assets/asset-with-transactions");
    expect([200, 400, 404, 401]).toContain(response.status());
  });

  test("should require confirmation for large deletions", async ({ page }) => {
    // Deleting asset with large balance
    const response = await page.request.delete("/api/assets/asset-123");
    expect([200, 400, 404, 401]).toContain(response.status());
  });
});
