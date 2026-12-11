import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Interview from "../models/interview.model.js";
import {
    calculateOverallScore,
    calculateQuestionScore,
    createZeroFeedback,
    normalizeAnswerSubmission,
    parseFeedbackResponse,
    SCORE_DIMENSIONS,
    SCORE_WEIGHTS,
    validateFeedbackPayload,
    validateInterviewSummary,
} from "./scoring.js";
import { STACK_QUEUE_EVALUATION_CASES } from "../evaluation/stackQueueCases.js";
import {
    getDisplayedOverallScore,
    getDisplayedQuestionScore,
} from "../../../../frontend/src/utils/interviewScore.js";

const completeDimensions = Object.fromEntries(SCORE_DIMENSIONS.map((key) => [key, 80]));

function validFeedback(overrides = {}) {
    return {
        ...completeDimensions,
        feedback: "The response addresses the main idea.",
        improvements: ["Explain one example.", "Use precise terms.", "Organize the response."],
        modelAnswer: "A stack is LIFO; a queue is FIFO.",
        ...overrides,
    };
}

describe("question score generation and validation", () => {
    it("uses every dimension once with weights summing to one", () => {
        assert.equal(Object.keys(SCORE_WEIGHTS).length, SCORE_DIMENSIONS.length);
        assert.equal(Object.values(SCORE_WEIGHTS).reduce((sum, value) => sum + value, 0), 1);
        assert.equal(calculateQuestionScore(completeDimensions), 80);
    });

    it("recomputes rather than trusting a model-supplied question score", () => {
        const scored = validateFeedbackPayload(validFeedback({ score: 12 }));
        assert.equal(scored.score, 80);
    });

    it("rejects a missing dimension and scores outside 0-100", () => {
        const missing = validFeedback();
        delete missing.clarity;
        assert.throws(() => validateFeedbackPayload(missing), /Invalid or missing score dimension: clarity/);
        assert.throws(
            () => validateFeedbackPayload(validFeedback({ correctness: 101 })),
            /Invalid or missing score dimension: correctness/
        );
        assert.throws(
            () => validateFeedbackPayload(validFeedback({ relevance: -1 })),
            /Invalid or missing score dimension: relevance/
        );
    });

    it("rejects malformed JSON and malformed feedback fields", () => {
        assert.throws(() => parseFeedbackResponse("not-json"), SyntaxError);
        assert.throws(
            () => validateFeedbackPayload(validFeedback({ improvements: ["only one"] })),
            /exactly three/
        );
        assert.throws(
            () => validateFeedbackPayload(validFeedback({ modelAnswer: " " })),
            /Model answer/
        );
    });

    it("parses fenced JSON and adds the deterministic score", () => {
        const parsed = parseFeedbackResponse(`\`\`\`json\n${JSON.stringify(validFeedback())}\n\`\`\``);
        assert.equal(parsed.score, 80);
    });
});

describe("overall score aggregation", () => {
    it("keeps a single question score unchanged", () => {
        assert.equal(calculateOverallScore([{ feedback: { score: 48 } }]), 48);
    });

    it("takes the rounded arithmetic mean across multiple question scores", () => {
        assert.equal(calculateOverallScore([
            { feedback: { score: 48 } },
            { feedback: { score: 76 } },
            { feedback: { score: 91 } },
        ]), 72);
    });

    it("counts an attempted question with a missing score as zero", () => {
        assert.equal(calculateOverallScore([
            { feedback: { score: 48 } },
            { feedback: {} },
            { feedback: { score: 80 } },
        ]), 43);
    });

    it("returns zero for zero questions and a zero-valued answer", () => {
        assert.equal(calculateOverallScore([]), 0);
        assert.equal(calculateOverallScore([{ feedback: { score: 0 } }]), 0);
    });

    it("does not let invalid scores raise an aggregate", () => {
        assert.equal(calculateOverallScore([
            { feedback: { score: 60 } },
            { feedback: { score: 101 } },
        ]), 30);
    });

    it("keeps early termination limited to the attempted prefix", () => {
        const allQuestions = [
            { feedback: { score: 70 } },
            { feedback: { score: 0 } }, // explicitly skipped or empty attempt
            { feedback: { score: 0 } }, // unanswered future question
            { feedback: { score: 0 } },
        ];
        assert.equal(calculateOverallScore(allQuestions.slice(0, 2)), 35);
    });

    it("creates deterministic zero feedback for empty and skipped answers", () => {
        assert.equal(createZeroFeedback("Skipped").score, 0);
        assert.equal(createZeroFeedback("Empty").correctness, 0);
    });
});

describe("report consistency and evaluation fixture", () => {
    it("displays the persisted backend overall and question scores without recomputing", () => {
        assert.equal(getDisplayedOverallScore({ overallScore: 48 }), 48);
        assert.equal(getDisplayedQuestionScore({ feedback: { score: 48 } }), 48);
        assert.equal(getDisplayedOverallScore(null), 0);
        assert.equal(getDisplayedQuestionScore({}), 0);
    });

    it("validates score ranges on the persisted Mongoose schema", async () => {
        const interview = new Interview({
            userId: "507f1f77bcf86cd799439011",
            type: "technical",
            role: "Software Engineer",
            overallScore: 101,
            questions: [{ question: "Q?", feedback: { score: -1 } }],
        });
        await assert.rejects(interview.validate(), (error) => {
            assert.ok(error.errors.overallScore);
            assert.ok(Object.keys(error.errors).some((path) => path.includes("feedback.score")));
            return true;
        });
    });

    it("rejects a blank submission unless the caller explicitly skips, times out, or ends early", () => {
        assert.equal(normalizeAnswerSubmission({ answer: "  " }).accepted, false);
        assert.deepEqual(
            normalizeAnswerSubmission({ answer: "", skipped: true }),
            {
                accepted: true,
                answerText: "",
                persistedAnswer: "",
                isFinishingEarly: false,
                isSkipped: true,
                isTimedOut: false,
                noAnswer: true,
            }
        );
        assert.equal(normalizeAnswerSubmission({ answer: "", timedOut: true }).noAnswer, true);
        assert.equal(normalizeAnswerSubmission({ answer: "", finishEarly: true }).noAnswer, true);
    });

    it("keeps a substantive answer on timeout or early end eligible for scoring", () => {
        const timedOut = normalizeAnswerSubmission({ answer: "LIFO means last in, first out", timedOut: true });
        assert.equal(timedOut.accepted, true);
        assert.equal(timedOut.noAnswer, false);
        const earlyEnd = normalizeAnswerSubmission({ answer: "A queue is FIFO", finishEarly: true });
        assert.equal(earlyEnd.accepted, true);
        assert.equal(earlyEnd.noAnswer, false);
    });

    it("keeps the 15 rubric cases complete and bounded", () => {
        assert.equal(STACK_QUEUE_EVALUATION_CASES.length, 15);
        for (const sample of STACK_QUEUE_EVALUATION_CASES) {
            assert.ok(sample.id && sample.category && sample.rationale);
            for (const range of Object.values(sample.expected)) {
                assert.equal(range.length, 2);
                assert.ok(range[0] >= 0 && range[1] <= 100 && range[0] <= range[1]);
            }
        }
    });

    it("does not accept or return an LLM-generated overall score", () => {
        const validated = validateInterviewSummary({
            overallScore: 12,
            summary: "A short summary.",
            strengths: ["s1", "s2", "s3"],
            weaknesses: ["w1", "w2", "w3"],
            recommendations: ["r1", "r2", "r3", "r4", "r5"],
        });
        assert.equal("overallScore" in validated, false);
    });
});
