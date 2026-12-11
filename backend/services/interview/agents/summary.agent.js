import llm from "../config/llm.js";
import summaryPrompt from "../prompts/summaryPrompt.js";
import { validateInterviewSummary } from "../utils/scoring.js";

export const summaryAgent = async (data) => {

    try {
        const prompt = summaryPrompt(data)

        const response = await llm.invoke(prompt)

        const cleaned = response.content
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();

        return validateInterviewSummary(JSON.parse(cleaned))
    } catch {
        console.error("Summary agent returned an invalid response");
        throw new Error("Failed to generate Summary");
        
    }
}
