import { randomUUID } from "node:crypto";
import { canvasCloverSystemPrompt } from "../../../src/server/clover-prompts.mjs";

export function appClover(session, promptContributions = []) {
    const history = [];
    const systemPrompt = canvasCloverSystemPrompt(promptContributions);
    return {
        async send(prompt, town) {
            const id = randomUUID();
            const message = {
                role: "user",
                content: { type: "text", text: JSON.stringify({ question: prompt, town }) },
            };
            const response = await session.rpc.mcp.executeSampling({
                serverName: "repotown",
                requestId: id,
                mcpRequestId: id,
                request: {
                    systemPrompt,
                    messages: [...history, message],
                    maxTokens: 16_384,
                },
            });
            if (response.action !== "success") throw new Error("Copilot did not complete Clover's inference.");
            const content = response.result?.content;
            const answer = (Array.isArray(content) ? content : [content])
                .filter(part => part?.type === "text" && typeof part.text === "string")
                .map(part => part.text).join("\n").trim();
            if (!answer) throw new Error("Copilot returned no Clover reply.");
            history.push(
                { role: "user", content: { type: "text", text: prompt } },
                { role: "assistant", content: { type: "text", text: answer } },
            );
            if (history.length > 8) history.splice(0, 2);
            return { answer };
        },
        async close() { history.length = 0; },
    };
}
