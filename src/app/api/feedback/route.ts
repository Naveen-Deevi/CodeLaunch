import { NextResponse } from "next/server";
import { streamText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

export async function POST(req: Request) {
  try {
    let body: {
      problem?: { title?: string; description?: string };
      userCode?: string;
      language?: string;
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const { problem, userCode, language } = body;

    if (!userCode || !language) {
      return NextResponse.json({ error: "userCode and language are required" }, { status: 400 });
    }

    const prompt = `You are an expert algorithmic code reviewer and software engineer.
A student submitted a solution that PASSED all test cases. Provide constructive analysis and feedback.

Problem: ${problem?.title ?? "Unknown"}
${problem?.description ? `Description: ${problem.description.slice(0, 400)}` : ""}

Language: ${language}

Student's Solution:
\`\`\`${language}
${userCode}
\`\`\`

Instructions:
Format your response with clear markdown headings and bullet points. Never write run-on single-line paragraphs. Use this exact structure:

### 1. Complexity Analysis
- **Time Complexity**: O(...) — explanation
- **Space Complexity**: O(...) — explanation

### 2. Optimization Potential
Explain whether and how it can be improved, or if it is already optimal.

### 3. Best Practices & Code Quality
- Tip 1
- Tip 2

Keep the response cleanly spaced, structured, and under 250 words.`;

    const finetunedUrl = process.env.FINETUNED_MODEL_URL || "http://127.0.0.1:11435/api/generate";

    // ── 1. Priority: Try Fine-tuned Model ────────────────────────────────────
    if (finetunedUrl) {
      try {
        const ftRes = await fetch(finetunedUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [
              {
                role: "system",
                content:
                  "You are an expert algorithmic code reviewer. Analyze the student's solution for time complexity, space complexity, and optimization opportunities. Keep your feedback structured, educational, and under 250 words.",
              },
              {
                role: "user",
                content: prompt,
              },
            ],
            max_tokens: 500,
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (ftRes.ok) {
          const ftData = await ftRes.json();
          if (ftData?.response) {
            return new Response(ftData.response, {
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            });
          }
        }
      } catch (ftErr: unknown) {
        console.warn("Fine-tuned feedback skipped/failed, falling back to base model:", ftErr instanceof Error ? ftErr.message : ftErr);
      }
    }

    // ── 2. Fallback: Local Ollama / Base Model ─────────────────────────────────
    let ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/v1";
    if (ollamaBaseUrl.endsWith("/api")) ollamaBaseUrl = ollamaBaseUrl.replace("/api", "/v1");
    const ollama = createOpenAI({ baseURL: ollamaBaseUrl, apiKey: "ollama" });

    const modelName = process.env.OLLAMA_MODEL || "qwen2.5:3b";
    const result = await streamText({
      model: ollama(modelName),
      prompt,
      maxOutputTokens: 500,
    });

    return result.toTextStreamResponse();
  } catch (error: unknown) {
    console.error("Feedback API error:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Unable to generate feedback right now. Please try again." },
      { status: 500 }
    );
  }
}
