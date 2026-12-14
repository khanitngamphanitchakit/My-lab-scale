import { describe, expect, it } from "vitest";
import { clearLoginFailures, loginLocked, recordLoginFailure } from "@/app/admin/login-limit";

let address = 0;
/** A different visitor for each test, so one test's failures never lock another. */
const visitor = () => `login-visitor-${++address}`;

async function fail(who: string, times: number, at = Date.now()) {
  for (let i = 0; i < times; i++) await recordLoginFailure(who, at);
}

describe("login attempt limit", () => {
  it("allows nine failures and locks on the tenth", async () => {
    const who = visitor();
    await fail(who, 9);
    expect(await loginLocked(who)).toBe(false);
    await fail(who, 1);
    expect(await loginLocked(who)).toBe(true);
  });

  it("locks only the address that failed", async () => {
    const guesser = visitor(), colleague = visitor();
    await fail(guesser, 10);
    expect(await loginLocked(guesser)).toBe(true);
    expect(await loginLocked(colleague)).toBe(false);
  });

  it("unlocks once the 15-minute window has passed", async () => {
    const who = visitor();
    const start = Date.now();
    await fail(who, 10, start);
    expect(await loginLocked(who, start + 14 * 60 * 1000)).toBe(true);
    expect(await loginLocked(who, start + 16 * 60 * 1000)).toBe(false);
  });

  it("starts the count again after a successful sign-in", async () => {
    const who = visitor();
    await fail(who, 9);
    await clearLoginFailures(who);
    await fail(who, 1);
    expect(await loginLocked(who)).toBe(false);
  });
});
