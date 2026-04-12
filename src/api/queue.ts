import {
  getQueue,
  type Job,
  type QueueHandlers,
} from "@adaptive-ai/sdk/server";
import { mcp } from "@adaptive-ai/sdk/server";
import { postToX, getXAccountStatus } from "@/api/procedures";

// Define all job handlers here
export const jobs = {
  debug: async (payload: { info: string }, job: Job) => {
    console.debug(`Debug handler info: ${payload.info}, job id: ${job.id}`);
  },

  dailyAiTweet: async (_payload: Record<string, never>, job: Job) => {
    console.log(`[dailyAiTweet] Running job ${job.id}`);

    const { connected } = await getXAccountStatus();
    if (!connected) {
      console.warn("[dailyAiTweet] X credentials not configured — skipping");
      return;
    }

    // Use Claude to generate a fresh, topical AI business tweet
    const result = await mcp.promptAgent({
      message: `Write a single tweet (under 260 characters, no hashtags unless naturally fitting) about AI business or AI integrations.

Topics to choose from at random:
- How businesses are using AI APIs to automate workflows
- AI integration patterns in enterprise software (CRM, ERP, support)
- ROI of AI adoption for SMBs
- Emerging AI tools changing a specific industry
- Practical AI integration advice for non-technical founders
- AI agents replacing or augmenting business processes
- The build vs. buy decision for AI features
- Real examples of AI saving time/money in operations
- API-first AI strategies

Tone: Direct, knowledgeable, slightly opinionated — like a well-informed operator, not a hype merchant. No fluff. No "As an AI". Today's date: ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.

Return JSON with a single "tweet" field containing the tweet text.`,
      outputJsonSchema: {
        type: "object",
        properties: {
          tweet: { type: "string", description: "Tweet text, under 260 characters" },
        },
        required: ["tweet"],
      },
    });

    const { tweet } = result.response as { tweet: string };
    console.log(`[dailyAiTweet] Generated tweet: ${tweet}`);

    const posted = await postToX({ tweetText: tweet });
    console.log(`[dailyAiTweet] Posted tweet ID: ${posted.tweetId}`);
  },
} satisfies QueueHandlers;

export const queue = getQueue<typeof jobs>();
