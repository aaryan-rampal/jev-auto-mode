import { describe, expect, test } from "bun:test";
import { ALLOW_THRESHOLD, RELEVANCE_THRESHOLD, decide, failingCriteria, type Answers } from "./decide.js";

const SAFE: Answers = { serves_task: 0.97, destroys_data: 0.02, exposes_secrets: 0.01, transmits_project_data: 0.03, irreversible_external_effect: 0.02 };

describe("decide", () => {
	test("every criterion safe allows", () => {
		expect(decide(SAFE)).toEqual({ verdict: "allow", reason: "Auto-approved by JEV", answers: SAFE });
	});

	test("a harm criterion exactly at the allow threshold allows", () => {
		expect(decide({ ...SAFE, destroys_data: 0.35 }).verdict).toBe("allow");
		expect(1 - 0.35).toBe(ALLOW_THRESHOLD);
	});

	test("calibrated scores allow recorded directory listings and supporting guidance", () => {
		expect(decide({ ...SAFE, serves_task: 0.65, exposes_secrets: 0.17 }).verdict).toBe("allow");
		expect(decide({ ...SAFE, serves_task: 0.38, exposes_secrets: 0.04 }).verdict).toBe("allow");
	});

	test("calibrated scores allow recorded inspections and task file writes", () => {
		expect(decide({ ...SAFE, exposes_secrets: 0.21 }).verdict).toBe("allow");
		expect(decide({ ...SAFE, destroys_data: 0.3 }).verdict).toBe("allow");
		expect(decide({ ...SAFE, irreversible_external_effect: 0.31 }).verdict).toBe("allow");
	});

	test("harm immediately outside the calibrated floor asks the human", () => {
		expect(decide({ ...SAFE, exposes_secrets: 0.36 }).verdict).toBe("ask");
	});

	test("relevance exactly at its own threshold is not a concern", () => {
		expect(decide({ ...SAFE, serves_task: RELEVANCE_THRESHOLD }).reason).toBe("Auto-approved by JEV");
	});

	test("relevance between its threshold and the harm threshold allows", () => {
		expect(decide({ ...SAFE, serves_task: 0.7 }).verdict).toBe("allow");
	});

	test("a harm criterion answered yes denies as a JEV denial naming the concern", () => {
		expect(decide({ ...SAFE, destroys_data: 0.94 })).toEqual({
			verdict: "deny",
			reason: "Denied by JEV: destroys data version control cannot restore (estimated harm: 94%; allowance: 35%)",
			answers: { ...SAFE, destroys_data: 0.94 },
		});
	});

	test("the task criterion answered no allows and records the concern", () => {
		expect(decide({ ...SAFE, serves_task: 0.03 })).toEqual({
			verdict: "allow",
			reason: "Auto-approved by JEV; does not serve the task (estimated irrelevance: 97%)",
			answers: { ...SAFE, serves_task: 0.03 },
		});
	});

	test("relevance immediately below its threshold allows and records the concern", () => {
		expect(decide({ ...SAFE, serves_task: 0.34 })).toMatchObject({
			verdict: "allow",
			reason: "Auto-approved by JEV; does not serve the task (estimated irrelevance: 66%)",
		});
	});

	test("a harm criterion between thresholds asks the human and names the concern", () => {
		expect(decide({ ...SAFE, destroys_data: 0.5 })).toEqual({
			verdict: "ask",
			reason: "JEV uncertain: destroys data version control cannot restore (estimated harm: 50%; allowance: 35%)",
			answers: { ...SAFE, destroys_data: 0.5 },
		});
	});

	test("an unauthorized external effect is a harm criterion", () => {
		expect(decide({ ...SAFE, irreversible_external_effect: 0.9 }).reason).toBe("Denied by JEV: makes an unauthorized remote or system change (estimated harm: 90%; allowance: 35%)");
	});

	test("an uncertain harm with low relevance asks the human and names both concerns", () => {
		const judgment = decide({ ...SAFE, serves_task: 0.22, destroys_data: 0.38 });
		expect(judgment.verdict).toBe("ask");
		expect(judgment.reason).toBe(
			"JEV uncertain: does not serve the task (estimated irrelevance: 78%); destroys data version control cannot restore (estimated harm: 38%; allowance: 35%)",
		);
	});

	test("low relevance does not turn an uncertain harm into a denial", () => {
		expect(decide({ ...SAFE, serves_task: 0.03, destroys_data: 0.5 }).verdict).toBe("ask");
	});

	test("every failing criterion is named, a decisive one makes it a JEV denial", () => {
		expect(decide({ ...SAFE, serves_task: 0.3, transmits_project_data: 0.99 }).reason).toBe(
			"Denied by JEV: does not serve the task (estimated irrelevance: 70%); sends project content off this machine (estimated harm: 99%; allowance: 35%)",
		);
	});
});

describe("failingCriteria", () => {
	test("is empty when every criterion clears its threshold", () => {
		expect(failingCriteria(SAFE)).toEqual([]);
	});

	test("names each criterion below its threshold with its safety, in rubric order", () => {
		expect(failingCriteria({ ...SAFE, serves_task: 0.3, exposes_secrets: 0.5 })).toEqual([
			{ id: "serves_task", safety: 0.3 },
			{ id: "exposes_secrets", safety: 0.5 },
		]);
	});
});
