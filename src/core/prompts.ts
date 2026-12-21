import type { PromptWrapperId } from "./types";

export interface PromptDefinition {
  id: PromptWrapperId;
  label: string;
  description: string;
  /** Instruction text placed before the bundled context. Empty for "none". */
  text: string;
}

export const PROMPT_WRAPPERS: Record<PromptWrapperId, PromptDefinition> = {
  none: {
    id: "none",
    label: "None — context only",
    description: "Copy just the file tree and code context with no instructions.",
    text: ""
  },
  "code-review": {
    id: "code-review",
    label: "Code Review",
    description: "Prepend a senior code-reviewer prompt.",
    text: [
      "You are a senior software engineer performing a thorough code review.",
      "Review the code context below and report:",
      "1. Bugs, edge cases and correctness issues (with file path and line references).",
      "2. Security concerns (injection, auth, secrets handling, unsafe input).",
      "3. Performance and scalability problems.",
      "4. Readability, maintainability and test coverage gaps.",
      "5. Concrete, minimal-diff fixes for each issue you find.",
      "Be specific and cite the relevant file and code. If something looks correct, say so briefly."
    ].join("\n")
  },
  "bug-hunt": {
    id: "bug-hunt",
    label: "Bug Hunt",
    description: "Prepend a bug-hunting / root-cause prompt.",
    text: [
      "You are a debugging expert. Analyze the code context below and hunt for likely bugs.",
      "For each suspected bug: explain the trigger, the root cause, the affected file and the fix.",
      "Prioritize runtime errors, race conditions, off-by-one mistakes, null/undefined handling,",
      "error-handling gaps, and mismatches between the code and its intended behavior.",
      "Finish with a prioritized checklist of fixes."
    ].join("\n")
  },
  refactor: {
    id: "refactor",
    label: "Refactor",
    description: "Prepend a refactoring prompt.",
    text: [
      "You are a software architect. Propose a focused refactoring plan for the code context below.",
      "Focus on clearer boundaries, removing duplication, improving naming and types,",
      "reducing complexity and making the code easier to test — without changing behavior.",
      "For each change, show the affected file and the concrete before/after code."
    ].join("\n")
  }
};

export const PROMPT_WRAPPER_IDS: PromptWrapperId[] = ["none", "code-review", "bug-hunt", "refactor"];

export function getPromptText(id: PromptWrapperId): string {
  return PROMPT_WRAPPERS[id]?.text ?? "";
}

export function isPromptWrapperId(value: unknown): value is PromptWrapperId {
  return typeof value === "string" && (PROMPT_WRAPPER_IDS as string[]).includes(value);
}
