import { NextResponse } from "next/server";
import { streamText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

export async function POST(req: Request) {
  try {
    let body: {
      problem?: { title?: string; description?: string };
      userCode?: string;
      language?: string;
      failedTest?: { input?: string; expectedOutput?: string; actualOutput?: string };
      error?: string;
    };

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const { problem, userCode, language, failedTest, error } = body;

    if (!userCode || !language) {
      return NextResponse.json({ error: "userCode and language are required" }, { status: 400 });
    }

    let ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/v1";
    if (ollamaBaseUrl.endsWith("/api")) ollamaBaseUrl = ollamaBaseUrl.replace("/api", "/v1");
    const ollama = createOpenAI({ baseURL: ollamaBaseUrl, apiKey: "ollama" });

    const prompt = `You are a helpful programming tutor. A student's solution failed. Provide a concise, educational explanation.

Problem: ${problem?.title ?? "Unknown"}
${problem?.description ? `Description: ${problem.description.slice(0, 500)}` : ""}

Language: ${language}

Student's Code:
\`\`\`${language}
${userCode}
\`\`\`

${failedTest
        ? `Failed Test Case:
Input: ${failedTest.input ?? "N/A"}
Expected Output: ${failedTest.expectedOutput ?? "N/A"}
Actual Output: ${failedTest.actualOutput ?? "N/A"}`
        : ""
      }

${error ? `Compiler/Runtime Error:\n${error}` : ""}

Instructions:
Format with clear markdown bullet points and spacing. Never write run-on single-line paragraphs.
- **Why it failed**: Explain the root cause in 1-2 clear sentences.
- **Where to look**: Point to the specific logic or variable causing the failure.
- **Hint**: Suggest what edge-case or invariant the student should think about (do NOT give the code fix).
Keep the response structured and under 200 words.`;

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
                  "You are a helpful programming tutor. A student's solution failed. Provide a concise, educational explanation. Explain WHY the solution fails in 2-4 sentences. Point to the specific part of the code causing the issue. Suggest what the student should think about, NOT the exact fix. Do NOT rewrite their entire solution. Do NOT give the answer directly. Be encouraging and educational. Keep the response under 200 words.",
              },
              {
                role: "user",
                content: prompt,
              },
            ],
            max_tokens: 400,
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
      } catch (ftErr: any) {
        console.warn("Fine-tuned model explanation skipped/failed, falling back to base model:", ftErr?.message ?? ftErr);
      }
    }

    // ── 2. Fallback: Local Ollama / Base Model ─────────────────────────────────
    const modelName = process.env.OLLAMA_MODEL || "qwen2.5:3b";
    const result = await streamText({
      model: ollama(modelName),
      prompt,
      maxOutputTokens: 400,
    });

    // Return as streaming response
    return result.toTextStreamResponse();
  } catch (error: any) {
    console.error("Explain API error:", error?.message ?? error);
    return NextResponse.json(
      { error: "Unable to generate explanation right now. Please try again." },
      { status: 500 }
    );
  }
}
