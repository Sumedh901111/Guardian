import llm from "../config/llm.js";
import feedbackPrompt from "../prompts/feedbackPrompt.js";





export const feedbackAgent = async (data) => {
    let response;
    try {
        const prompt = feedbackPrompt(data)

        response = await llm.invoke(prompt)

        const cleaned = response.content
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();

        const parsed = JSON.parse(cleaned);
        return {
            ...parsed,
            modelAnswer: typeof parsed.modelAnswer === "string" ? parsed.modelAnswer.trim() : "",
        };
    } catch (error) {
        console.log("Feedback Agent Parse Error");
        console.log(response?.content || error.message);

        throw new Error("Failed to generate feedback");
    }
}