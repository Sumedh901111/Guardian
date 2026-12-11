import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firebaseCredentialsFromEnv } from "./firebaseCredentials.js";

describe("firebaseCredentialsFromEnv", () => {
  it("maps the required environment values and expands escaped newlines", () => {
    assert.deepEqual(
      firebaseCredentialsFromEnv({
        FIREBASE_PROJECT_ID: "test-project",
        FIREBASE_CLIENT_EMAIL: "service-account@example.test",
        FIREBASE_PRIVATE_KEY: "first-line\\nsecond-line",
      }),
      {
        projectId: "test-project",
        clientEmail: "service-account@example.test",
        privateKey: "first-line\nsecond-line",
      }
    );
  });

  it("reports missing variable names without printing values", () => {
    assert.throws(
      () => firebaseCredentialsFromEnv({ FIREBASE_PROJECT_ID: "test-project" }),
      /FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY/
    );
  });
});
