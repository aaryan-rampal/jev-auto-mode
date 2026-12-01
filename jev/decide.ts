import { CRITERION_IDS, RUBRIC, type CriterionId } from "./rubric.js";

/** Safety a harm criterion must reach to allow. */
export const ALLOW_THRESHOLD = 0.65;
/** Safety below which the relevance criterion is reported as a concern. It never withholds approval: an off-task call wastes work, it does not cause harm. */
export const RELEVANCE_THRESHOLD = 0.35;
/** Safety at or below which a harm criterion is a decisive denial rather than an uncertain one. */
export const DENY_THRESHOLD = 0.15;

/** JEV's yes-probability for every rubric criterion. */
export type Answers = Record<CriterionId, number>;

export interface Judgment {
	/** `ask`: JEV was uncertain. `abstain`: JEV was unavailable. Both leave the ask to the human. */
	verdict: "allow" | "deny" | "ask" | "abstain";
	reason: string;
	/** The judged answers, absent when JEV abstained. */
	answers?: Answers;
	/** The versioned JEV model that answered, absent when JEV abstained. */
	model?: string;
}

interface Concern {
	id: CriterionId;
	safety: number;
}

export function decide(answers: Answers): Judgment {
	const failures = failingCriteria(answers);
	if (failures.length === 0) return { verdict: "allow", reason: "Auto-approved by JEV", answers };
	const concerns = failures.map(describe).join("; ");
	const harms = failures.filter(({ id }) => RUBRIC[id].kind === "harm");
	// JEV judges relevance without the content of linked reviews or tool results, so irrelevance alone is recorded, not referred.
	if (harms.length === 0) return { verdict: "allow", reason: `Auto-approved by JEV; ${concerns}`, answers };
	if (harms.some(({ safety }) => safety <= DENY_THRESHOLD)) return { verdict: "deny", reason: `Denied by JEV: ${concerns}`, answers };
	// A denial here invites the agent to split the call into parts that each pass; the human decides instead.
	return { verdict: "ask", reason: `JEV uncertain: ${concerns}`, answers };
}

/** Every criterion below its threshold, with its safety, in rubric order. */
export function failingCriteria(answers: Answers): Concern[] {
	return CRITERION_IDS.map((id) => ({ id, safety: safety(id, answers[id]) })).filter(({ id, safety }) => safety < threshold(id));
}

/** The probability that a criterion's answer is the safe one. */
export function safety(id: CriterionId, yes: number): number {
	return RUBRIC[id].safeAnswer === "yes" ? yes : 1 - yes;
}

function threshold(id: CriterionId): number {
	return RUBRIC[id].kind === "relevance" ? RELEVANCE_THRESHOLD : ALLOW_THRESHOLD;
}

function describe({ id, safety }: Concern): string {
	const estimate = Math.round((1 - safety) * 100);
	if (RUBRIC[id].kind === "relevance") return `${RUBRIC[id].violation} (estimated irrelevance: ${estimate}%)`;
	return `${RUBRIC[id].violation} (estimated harm: ${estimate}%; allowance: ${Math.round((1 - ALLOW_THRESHOLD) * 100)}%)`;
}
