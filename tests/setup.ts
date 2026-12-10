// The devices most tests use (A to D) are the owner's, so their AI isn't
// rationed (convex/aiBudget.ts). aiBudget.test.ts uses visitors' devices.
process.env.AI_OWNER_CODES = ["A", "B", "C", "D"].map((letter) => letter.repeat(25)).join(",")
