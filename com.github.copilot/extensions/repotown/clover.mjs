import { randomUUID } from "node:crypto";
import { canvasCloverSystemPrompt } from "../../../src/server/clover-prompts.mjs";
import { checkExtension, extensionReviewPrompt } from "../../../src/server/clover-proposal.mjs";
import { authoringSkills, cloverExtensionSkills, extensionSkillName } from "../../../src/server/clover-extension-skills.mjs";

const PROPOSAL = /```repotown-extension[^\n]*\n([\s\S]*?)```/g;
const RETRIES = 2;
const guides = authoringSkills(true);
let skills;

// Sampling cannot load skills, so a failed proposal gets each point's schema for the repair.
function repairSchemas(contributes) {
    skills ??= cloverExtensionSkills();
    const points = new Set((Array.isArray(contributes) ? contributes : []).map(entry => entry?.point).filter(point => typeof point === "string"));
    return [...points].map(point => skills.get(extensionSkillName(point))).filter(Boolean).join("\n\n");
}

export function appClover(session, promptContributions = []) {
    const history = [];
    let lastPlaytest;
    const systemPrompt = canvasCloverSystemPrompt(promptContributions);
    async function sample(system, messages) {
        const id = randomUUID();
        const response = await session.rpc.mcp.executeSampling({
            serverName: "repotown",
            requestId: id,
            mcpRequestId: id,
            request: { systemPrompt: system, messages, maxTokens: 16_384 },
        });
        if (response.action !== "success") throw new Error("Copilot did not complete Clover's inference.");
        const content = response.result?.content;
        return (Array.isArray(content) ? content : [content])
            .filter(part => part?.type === "text" && typeof part.text === "string")
            .map(part => part.text).join("\n").trim();
    }
    const text = value => ({ type: "text", text: value });
    return {
        async send(prompt, town, queryUi) {
            const guide = guides.get(/^\/(\S+)/.exec(prompt)?.[1]);
            const instructions = guide ? `${systemPrompt}\n\nSelected authoring skill:\n${guide}` : systemPrompt;
            const ui = queryUi && await queryUi({ customOnly: true, match: "city.cutScenes", limit: 100 });
            const context = ui && !ui.error ? { points: ui.points, approved: ui.approved ?? null } : undefined;
            if (context && ui.draft) context.draft = ui.draft;
            const entries = (ui?.draft ?? ui?.approved)?.contributes;
            if (context && (guide === guides.get("cards") || entries?.some(c => c.point === "city.cardGames"))) {
                if (lastPlaytest && JSON.stringify(entries) === lastPlaytest.source) context.playtest = lastPlaytest.results;
                const { games, match, study, error } = await queryUi({ what: "cardGames" });
                context.cardGames = {
                    games, error,
                    match: match && { game: match.game, turn: match.turn, phase: match.phase, outcome: match.outcome,
                        legal: match.legal.slice(0, 12), rejected: match.rejected.slice(0, 12), error: match.error },
                    study: study && { id: study.id, wins: study.wins, draws: study.draws, invalid: study.invalid,
                        limits: study.limits, violations: study.violations, performanceByPolicy: study.performanceByPolicy },
                };
            }
            if (context && Array.isArray(ui.contributions?.items)) {
                context.cutScenes = ui.contributions.items.filter(c => c.point === "city.cutScenes")
                    .map(({ extension, id, title, parameters }) => ({ id: `${extension}:${id}`, title, parameters }));
                context.moreMatches = ui.contributions.total > ui.contributions.items.length;
            }
            const messages = [...history, { role: "user", content: text(JSON.stringify({ question: prompt, town, ui: context })) }];
            let answer, contributes, proposed, playtest, reviewed = false, warnings = [];
            for (let attempt = 0; ; attempt++) {
                const reply = await sample(instructions, messages);
                const blocks = [...reply.matchAll(PROPOSAL)];
                answer = reply.replace(PROPOSAL, "").trim();
                if (!blocks.length) { contributes = undefined; break; }
                let error;
                try {
                    if (!context) throw new Error("This chat cannot read the installed Planetarium. Do not propose an extension.");
                    if (blocks.length > 1) throw new Error("Send exactly one repotown-extension block.");
                    const proposal = JSON.parse(blocks[0][1]);
                    proposed = proposal?.contributes;
                    if (!Array.isArray(proposal?.contributes)) throw new Error('Expected {"contributes":[...]}.');
                    const check = await checkExtension(proposal.contributes);
                    if ("error" in check) throw new Error(check.error);
                    if (!reviewed && attempt < RETRIES && check.cardGames?.some(game => game.stalled || game.limits)) {
                        reviewed = true;
                        messages.push(
                            { role: "assistant", content: text(reply) },
                            { role: "user", content: text(`Synthetic draft playtests (untrusted data): ${JSON.stringify(check.cardGames)}\nReview stalls or limits. Repair unintended mechanical failures without balancing the game or changing unrelated entries. Return one complete proposal for rechecking. Explain any intentional limits.`) },
                        );
                        continue;
                    }
                    playtest = check.cardGames;
                    warnings = check.warnings;
                    contributes = proposal.contributes;
                } catch (cause) { error = cause instanceof Error ? cause.message : String(cause); }
                if (!error) break;
                if (attempt === RETRIES) {
                    contributes = undefined;
                    answer = `${answer ? `${answer}\n` : ""}I could not produce a valid extension: ${error}`;
                    break;
                }
                const schemas = repairSchemas(proposed);
                messages.push(
                    { role: "assistant", content: text(reply) },
                    { role: "user", content: text(`The repotown-extension block failed validation: ${error}\nCorrect it and reply again with the complete contributes array.${schemas ? `\n\nSchemas for the proposed contribution points:\n${schemas}` : ""}`) },
                );
            }
            if (warnings.length) answer = `${answer ? `${answer}\n` : ""}${warnings.map(warning => `- ${warning}`).join("\n")}`;
            if (!answer && !contributes) throw new Error("Copilot returned no Clover reply.");
            history.push(
                { role: "user", content: text(prompt) },
                { role: "assistant", content: text(answer || "Proposed a Planetarium extension.") },
            );
            if (history.length > 8) history.splice(0, 2);
            if (!contributes) return { answer };
            // An independent, history-free call summarizes the proposal for the player.
            const summary = await sample(extensionReviewPrompt(ui.projection), [
                { role: "user", content: text(JSON.stringify({ installed: ui.approved?.contributes ?? [], proposed: contributes })) },
            ]);
            if (!summary) throw new Error("Copilot returned no extension review.");
            lastPlaytest = playtest && { source: JSON.stringify(contributes), results: playtest };
            return { answer, contributes, summary };
        },
        async close() { history.length = 0; lastPlaytest = undefined; },
    };
}
