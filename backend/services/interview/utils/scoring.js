export const SCORE_WEIGHTS = Object.freeze({
    correctness: 0.4,
    relevance: 0.2,
    clarity: 0.1,
    detail: 0.1,
    efficiency: 0.05,
    communication: 0.1,
    problemSolving: 0.025,
    creativity: 0.025,
});

export const SCORE_DIMENSIONS = Object.freeze(Object.keys(SCORE_WEIGHTS));

const REQUIRED_FEEDBACK_FIELDS = ["feedback", "improvements", "modelAnswer"];

export function calculateQuestionScore(dimensions) {
    if (!dimensions || typeof dimensions !== "object" || Array.isArray(dimensions)) {
        throw new TypeError("Score dimensions must be an object");
    }

    for (const dimension of SCORE_DIMENSIONS) {
        const value = dimensions[dimension];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
            throw new RangeError(`Invalid or missing score dimension: ${dimension}`);
        }
    }

    const totalWeight = Object.values(SCORE_WEIGHTS).reduce((sum, weight) => sum + weight, 0);
    if (Math.abs(totalWeight - 1) > Number.EPSILON * 10) {
        throw new Error("Score weights must sum to 1");
    }

    return Math.round(
        SCORE_DIMENSIONS.reduce(
            (sum, dimension) => sum + dimensions[dimension] * SCORE_WEIGHTS[dimension],
            0
        )
    );
}

export function validateFeedbackPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("Feedback response must be a JSON object");
    }

    for (const dimension of SCORE_DIMENSIONS) {
        const value = payload[dimension];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
            throw new RangeError(`Invalid or missing score dimension: ${dimension}`);
        }
    }

    for (const field of REQUIRED_FEEDBACK_FIELDS) {
        if (!(field in payload)) throw new TypeError(`Missing feedback field: ${field}`);
    }
    if (typeof payload.feedback !== "string" || !payload.feedback.trim()) {
        throw new TypeError("Feedback text must be a non-empty string");
    }
    if (!Array.isArray(payload.improvements) || payload.improvements.length !== 3 ||
        payload.improvements.some((item) => typeof item !== "string" || !item.trim())) {
        throw new TypeError("Feedback must contain exactly three non-empty improvements");
    }
    if (typeof payload.modelAnswer !== "string" || !payload.modelAnswer.trim()) {
        throw new TypeError("Model answer must be a non-empty string");
    }

    return {
        ...payload,
        modelAnswer: payload.modelAnswer.trim(),
        score: calculateQuestionScore(payload),
    };
}

export function parseFeedbackResponse(content) {
    if (typeof content !== "string") {
        throw new TypeError("Feedback response content must be a string");
    }
    const cleaned = content
        .replace(/^\s*```(?:json)?\s*/i, "")
        .replace(/\s*```\s*$/, "")
        .trim();
    return validateFeedbackPayload(JSON.parse(cleaned));
}

export function createZeroFeedback(message) {
    return {
        score: 0,
        correctness: 0,
        relevance: 0,
        clarity: 0,
        detail: 0,
        efficiency: 0,
        communication: 0,
        problemSolving: 0,
        creativity: 0,
        feedback: message,
        improvements: [
            "Attempt the question before continuing.",
            "State the key concepts clearly.",
            "Support the answer with an example.",
        ],
        modelAnswer: "",
    };
}

export function normalizeAnswerSubmission({ answer, skipped, timedOut, finishEarly }) {
    const answerText = typeof answer === "string" ? answer.trim() : "";
    const isFinishingEarly = finishEarly === true;
    const isSkipped = skipped === true;
    const isTimedOut = timedOut === true;

    return {
        accepted: Boolean(answerText || isFinishingEarly || isSkipped || isTimedOut),
        answerText,
        persistedAnswer: isSkipped ? "" : answerText,
        isFinishingEarly,
        isSkipped,
        isTimedOut,
        noAnswer: isSkipped || (isTimedOut && !answerText) || (isFinishingEarly && !answerText),
    };
}

export function calculateOverallScore(attemptedQuestions) {
    if (!Array.isArray(attemptedQuestions) || attemptedQuestions.length === 0) return 0;

    const total = attemptedQuestions.reduce((sum, question) => {
        const score = question?.feedback?.score;
        if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) {
            return sum;
        }
        return sum + score;
    }, 0);

    // Attempted questions with missing scores remain in the denominator as zero.
    return Math.round(total / attemptedQuestions.length);
}

export function validateInterviewSummary(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new TypeError("Interview summary must be a JSON object");
    }
    if (typeof payload.summary !== "string" || !payload.summary.trim()) {
        throw new TypeError("Interview summary text is required");
    }
    for (const field of ["strengths", "weaknesses", "recommendations"]) {
        if (!Array.isArray(payload[field]) ||
            payload[field].some((item) => typeof item !== "string" || !item.trim())) {
            throw new TypeError(`Interview summary field must be an array of strings: ${field}`);
        }
    }
    if (payload.strengths.length < 3 || payload.strengths.length > 5 ||
        payload.weaknesses.length < 3 || payload.weaknesses.length > 5 ||
        payload.recommendations.length !== 5) {
        throw new TypeError("Interview summary list lengths do not match the required format");
    }

    // The overall score is deliberately not accepted from the language model.
    return {
        summary: payload.summary.trim(),
        strengths: payload.strengths,
        weaknesses: payload.weaknesses,
        recommendations: payload.recommendations,
    };
}
