import llm from "../config/llm.js";
import feedbackPrompt from "../prompts/feedbackPrompt.js";
import { parseFeedbackResponse } from "../utils/scoring.js";





export const feedbackAgent = async (data) => {
    try {
        const response = await llm.invoke(feedbackPrompt(data));
        return parseFeedbackResponse(response.content);
    } catch {
        console.error("Feedback agent returned an invalid response");
        throw new Error("Failed to generate feedback");
    }
};
