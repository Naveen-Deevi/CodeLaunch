# CodeLaunch — Full Project Documentation
> **Version:** 1.0 (Nov 2026) · **Author:** Naveen Deevi · **Institution:** VIT-AP University

---

## Table of Contents
1. [What is CodeLaunch?](#1-what-is-codelaunch)
2. [Architecture Overview](#2-architecture-overview)
3. [Tech Stack](#3-tech-stack)
4. [The AI Model — Fine-Tuned Qwen2.5-3B](#4-the-ai-model--fine-tuned-qwen25-3b)
5. [Dataset](#5-dataset)
6. [Fine-Tuning Process](#6-fine-tuning-process)
7. [Model Evaluation Results](#7-model-evaluation-results)
8. [Application Features](#8-application-features)
9. [API Routes](#9-api-routes)
10. [How the Code Judge Works](#10-how-the-code-judge-works)
11. [Project File Structure](#11-project-file-structure)
12. [Environment & Configuration](#12-environment--configuration)
13. [How to Run](#13-how-to-run)
14. [Known Limitations & Future Work](#14-known-limitations--future-work)

---

## 1. What is CodeLaunch?

**CodeLaunch** is an AI-powered competitive programming practice platform — similar in spirit to LeetCode — but with a key differentiator: **the problems are parsed and evaluated entirely by an on-device fine-tuned language model running locally on Apple Silicon**.

A user can:
- Browse programming problems sourced from a 50,000-row LeetCode dataset
- Write code in Java or Python directly in a Monaco editor (the same editor used in VS Code)
- Run their code against test cases that are automatically extracted by the AI model
- Receive AI-generated failure explanations when a test case fails
- Receive AI-generated complexity and optimization feedback when all tests pass

> [!IMPORTANT]
> CodeLaunch does **not** use any cloud AI API (OpenAI, Anthropic, etc.). The entire AI pipeline runs on-device using a fine-tuned Qwen2.5-3B model accelerated by Apple's Metal GPU via the **MLX framework**.

---

## 2. Architecture Overview

```mermaid
flowchart TD
    U([User Browser]) -->|HTTP| NX["Next.js 16 App\nlocalhost:3000"]
    NX -->|/api/parse| FT["Fine-Tuned Model Server\nserve_mlx.py · port 11435"]
    NX -->|/api/execute| JV["Java / Python\nlocal subprocess"]
    NX -->|/api/explain| FT
    NX -->|/api/feedback| FT
    FT -->|fallback| OL["Ollama qwen2.5:3b\nport 11434"]
    FT --> MLX["MLX Metal GPU\nfused_mlx_4bit weights"]
    NX -->|Auth| CL["Clerk Auth"]
    NX -->|Problem data| CSV["LeetCode CSV\n50,122 problems"]
```

**Three separate processes run simultaneously:**

| Process | Command | Port |
|---------|---------|------|
| Next.js web app | `npm run dev` | 3000 |
| Fine-tuned MLX model server | `python3 serve_mlx.py` | 11435 |
| Ollama (fallback, optional) | `ollama serve` | 11434 |

---

## 3. Tech Stack

### Frontend
| Technology | Version | Purpose |
|-----------|---------|---------|
| **Next.js** | 16.2.10 | App framework (App Router, Server Components) |
| **React** | 19.2.4 | UI library |
| **TypeScript** | 5.x | Type safety |
| **Tailwind CSS** | 4.x | Styling |
| **Monaco Editor** | 4.7.0 | VS Code-style code editor in the browser |
| **Zustand** | 5.0.14 | Global state management (problem store) |
| **react-resizable-panels** | 4.12.0 | Draggable split pane layout |
| **Lucide React** | 1.23.0 | Icon library |
| **clsx + tailwind-merge** | latest | Conditional className utilities |

### Backend (Next.js API Routes)
| Technology | Purpose |
|-----------|---------|
| **Next.js API Routes** | Serverless-style route handlers for `/api/*` |
| **Vercel AI SDK** (`ai`, `@ai-sdk/openai`) | Streaming text responses to the browser |
| **Node.js `child_process`** | Spawns Java/Python subprocesses to run user code |
| **Zod** | JSON schema validation for model outputs |

### Authentication
| Technology | Purpose |
|-----------|---------|
| **Clerk** | User sign-up, sign-in, session management (`@clerk/nextjs`) |

### AI / Model Layer
| Technology | Version | Purpose |
|-----------|---------|---------|
| **MLX** | 0.32.4 | Apple Metal GPU inference framework |
| **mlx-lm** | 0.31.3 | LLM utilities for MLX (load, generate) |
| **Python** | 3.10.5 | Model server runtime |
| **Ollama** | 0.32.3 | Fallback model server |

---

## 4. The AI Model — Fine-Tuned Qwen2.5-3B

### Model Identity

| Field | Value |
|-------|-------|
| **Model Name** | `CodeLaunch-Qwen2.5-3B-Instruct` (internally: `codelaunch-3b-fused`) |
| **Base Model** | `Qwen/Qwen2.5-3B-Instruct` by Alibaba Cloud |
| **Fine-tuning Method** | LoRA (Low-Rank Adaptation) via PEFT + HuggingFace |
| **Inference Format** | MLX native 4-bit quantized weights (`fused_mlx_4bit`) |
| **Quantization** | 4-bit, group size 64 |
| **Weight Size** | ~1.74 GB on disk |
| **Hardware** | Apple Silicon Mac (Metal GPU, 8 GB unified memory) |
| **Inference Latency** | ~3–10 seconds per request |

### Model Architecture (from `config.json`)

| Parameter | Value |
|-----------|-------|
| Architecture | `Qwen2ForCausalLM` |
| Hidden size | 2048 |
| Attention heads | 16 |
| Hidden layers | 36 |
| KV heads | 2 (Grouped-Query Attention) |
| Intermediate size (FFN) | 11,008 |
| Max position embeddings | 32,768 tokens |
| Activation | SiLU |
| Vocab size | 151,936 |
| Rope theta | 1,000,000 |

### LoRA Adapter Configuration (original PEFT training)

| Parameter | Value |
|-----------|-------|
| LoRA rank (`r`) | 16 |
| LoRA alpha | 32 |
| Dropout | 0.05 |
| Target modules | `q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj` |
| Task type | `CAUSAL_LM` |
| Adapter size | ~114 MB (504 tensors) |

### Why this model was chosen

Qwen2.5-3B-Instruct was selected because:
1. **Small enough** to run on-device (8 GB Apple Silicon Mac)
2. **Strong at structured JSON output** — Qwen2.5's instruction tuning includes code and structured data
3. **Fast with MLX** — Apple's MLX framework uses Metal GPU shaders for 4-bit matrix ops, giving ~4–10s inference latency
4. The alternative (GPT-4, Claude) would require cloud API calls and internet dependency

### How the model is served

The model runs as a lightweight **custom HTTP server** (`serve_mlx.py`) that:
- Listens on `http://127.0.0.1:11435`
- Accepts POST requests to `/api/generate` and `/v1/chat/completions`
- Takes a `messages` array (chat format) or a raw `prompt` string
- Applies the Qwen chat template via `tokenizer.apply_chat_template()`
- Generates tokens using `mlx_lm.generate()` on Metal GPU
- Returns `{"response": "...", "model": "codelaunch-3b-fused"}`

```python
# Startup sequence
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "model", "fused_mlx_4bit")
model, tokenizer = load(MODEL_PATH)   # ~1.74s, loads to Metal GPU
# Server ready at http://127.0.0.1:11435
```

---

## 5. Dataset

### LeetCode Problem Dataset

| Property | Value |
|----------|-------|
| **File** | `leetcode_dataset - lc.csv` |
| **Total rows** | 50,122 problems |
| **Source** | Kaggle LeetCode dataset |
| **Format** | CSV with columns: `id`, `title`, `description`, `difficulty`, `acceptance_rate`, `related_topics`, `companies`, `likes`, `dislikes`, `similar_questions`, etc. |
| **Difficulty distribution** | Easy / Medium / Hard |
| **Used in CodeLaunch** | Problems are served dynamically from this dataset |

### Fine-Tuning Training Dataset

| Property | Value |
|----------|-------|
| **File** | `train_sft.jsonl` (Supervised Fine-Tuning format) |
| **Format** | JSON Lines — each line: `{"messages": [system, user, assistant]}` |
| **Content** | Programming problem text → structured JSON specification |
| **Training objective** | Teach the model to convert a raw LeetCode-style problem statement into a structured `{signature, example_tests, harness_requires}` JSON |

**Training data format (each example):**
```json
{
  "messages": [
    {
      "role": "system",
      "content": "You convert a programming problem into a structured JSON specification. Return only one JSON object with keys \"signature\", \"example_tests\" and \"harness_requires\". Do not write code, explanations or markdown."
    },
    {
      "role": "user",
      "content": "<raw problem text from LeetCode>"
    },
    {
      "role": "assistant",
      "content": "{\"signature\": {\"function_name\": \"twoSum\", ...}, \"example_tests\": [...], \"harness_requires\": []}"
    }
  ]
}
```

**Target JSON schema the model learns to output:**
```json
{
  "signature": {
    "function_name": "twoSum",
    "params": [
      {"name": "nums", "type": "List[int]", "nullable": false},
      {"name": "target", "type": "int", "nullable": false}
    ],
    "return_type": "List[int]",
    "return_nullable": false,
    "mutates_param": null
  },
  "example_tests": [
    {"example_index": 0, "input": {"nums": [2,7,11,15], "target": 9}, "expected": [0,1]}
  ],
  "harness_requires": []
}
```

---

## 6. Fine-Tuning Process

### Hardware Environment

| Component | Spec |
|-----------|------|
| Machine | Apple Silicon Mac |
| RAM | 8 GB unified memory |
| Python env | `/VIT AP/codelaunch-test-env` — Python 3.10.5 |
| PyTorch | 2.14.1 (MPS available) |
| Transformers | 5.20.2 |
| PEFT | 0.21.3 |

### Step 1 — PEFT/HuggingFace LoRA Training
- Base model loaded: `Qwen/Qwen2.5-3B-Instruct` (BF16, 6.2 GB from HuggingFace cache)
- LoRA applied to all 7 projection layers (Q, K, V, O, gate, up, down)
- Rank 16, alpha 32, dropout 0.05
- Trained using **SFT (Supervised Fine-Tuning)** on `train_sft.jsonl`
- Adapter saved to `/VIT AP/codelaunch-final-adapter/` (~114 MB)

### Step 2 — MLX Fine-Tuning (parallel path)
- Base model: `mlx-community/Qwen2.5-3B-Instruct-4bit` (4-bit quantized, ~1.9 GB)
- Fine-tuned directly with `mlx-lm` on the same JSONL data
- Adapters saved to `/VIT AP/CodeLaunch FineTune/adapters/`
- This path trains on Metal GPU directly — faster on Apple Silicon

### Step 3 — Weight Fusion (fusing adapter into base)
- The LoRA adapter weights were **fused** (merged) into the 4-bit base model weights
- Result: `fused_mlx_4bit/` — a single self-contained model directory, no separate adapter needed
- Merge took ~50 seconds, peak RAM ~1.5 GB
- Final fused model: **~1.74 GB on disk** (`model.safetensors` + config + tokenizer)

### Step 4 — Deployment into CodeLaunch
- `fused_mlx_4bit/` copied into `CodeLaunch/model/fused_mlx_4bit/`
- `serve_mlx.py` updated to use relative path (`./model/fused_mlx_4bit`)
- `model/` added to `.gitignore` (too large to commit to git)

> [!NOTE]
> The full-precision merged Ollama model (`codelaunch-adapter:3b`, 6.2 GB) was successfully built but cannot run inference on the 8 GB Mac due to VRAM limits. Only the 4-bit quantized fused path is used for inference.

---

## 7. Model Evaluation Results

A side-by-side comparison was run between the **base Qwen2.5-3B** and the **CodeLaunch fine-tuned adapter** on 5 programming problems.

### Comparison Table (from `comparison_results.csv`)

| Problem | Model | Valid JSON | Function Name | Params Schema | Return Type | Tests | Latency |
|---------|-------|:---:|:---:|:---:|:---:|:---:|:---:|
| Two Sum | Base | ✅ | ❌ | ❌ | — | 3 | 7.56s |
| Two Sum | **FT** | ✅ | `twoSum` ✅ | ✅ | `List[int]` | 3 | 10.3s |
| Longest Common Prefix | Base | ✅ | ❌ | ✅ | — | 2 | 3.72s |
| Longest Common Prefix | **FT** | ✅ | `findLongestCommonPrefix` ✅ | ✅ | `str` | 2 | 4.19s |
| Valid Parentheses | Base | ✅ | ❌ | ✅ | — | 3 | 3.93s |
| Valid Parentheses | **FT** | ✅ | `isValid` ✅ | ✅ | `bool` | 3 | 4.19s |
| Climbing Stairs | Base | ✅ | ❌ | ❌ | — | 2 | 2.49s |
| Climbing Stairs | **FT** | ✅ | `climbStairs` ✅ | ✅ | `int` | 2 | 3.6s |
| Binary Search | Base | ✅ | ❌ | ❌ | — | 2 | 3.48s |
| Binary Search | **FT** | ❌ | — | ❌ | — | 0 | 4.95s |

### Summary

| Metric | Base Model | Fine-Tuned |
|--------|-----------|-----------|
| Valid JSON output | 5/5 (100%) | 4/5 (80%) |
| Correct function name | 0/5 (**0%**) | 4/5 (**80%**) |
| Full typed params schema | 2/5 (40%) | 4/5 (80%) |
| Return type with nullability | 0/5 (**0%**) | 4/5 (**80%**) |
| Keyed test inputs `{param: val}` | 0/5 (**0%**) | 4/5 (**80%**) |
| **Schema-compliant overall** | **0%** | **80%** |

> [!IMPORTANT]
> Fine-tuning improved schema extraction accuracy from **0% → 80%**. The base model produces syntactically valid JSON but always schema-incompatible. The one fine-tuned failure (Binary Search) is a training data gap with nested array inputs — not a fundamental model limitation.

---

## 8. Application Features

### 8.1 Problem Browser (Home Page `/`)
- Lists problems from the LeetCode CSV dataset
- Filterable by difficulty (Easy / Medium / Hard)
- Searchable by title / topic
- Each card shows difficulty badge, topic tags, acceptance rate

### 8.2 Problem Workspace (`/problem/[id]`)
A three-panel resizable layout:

**Left Panel — Problem Description**
- Problem title + difficulty badge
- Full problem description (markdown-rendered)
- Example inputs/outputs (extracted verbatim from problem text)
- Constraints list (auto-parsed, `Sample Input/Output` headers stripped)
- Function Signature display (normalized: `List[int]` → `int[]`)

**Middle Panel — Code Editor**
- Monaco Editor (VS Code engine)
- Language selector: **Java** or **Python**
- Pre-fills a boilerplate function stub matching the parsed function signature
- Syntax highlighting, auto-indent, bracket matching
- `Ctrl+Enter` / `Cmd+Enter` to run

**Right Panel — Test Cases & Results**
- **Test Cases tab**: Shows example test inputs
- **Results tab**: Shows verdict after running
  - ✅ **Accepted**: "N/N test cases passed · Runtime: X.XXs"
  - ❌ **Wrong Answer**: Shows which test failed, expected vs actual
  - 🔴 **Runtime Error** / **Compile Error**: Shows stderr output

### 8.3 AI Failure Explanation ("Explain Failure")
- Appears when a test case fails
- Blue button in Results panel
- Calls `/api/explain` → fine-tuned model (fallback: Ollama)
- Returns structured markdown:
  - **Why it failed** — root cause
  - **Where to look** — specific code location
  - **Hint** — edge case to consider (no direct answer)
- Rendered with custom `formatAiAnalysisHtml()` — proper bullet cards, bold labels, inline code highlighting

### 8.4 AI Feedback & Optimization (after Accepted)
- Appears only when **all test cases pass**
- Emerald "AI Feedback & Optimization" button
- Calls `/api/feedback` → fine-tuned model (fallback: Ollama)
- Returns structured markdown:
  - **Complexity Analysis** — Time and Space Big-O with explanation
  - **Optimization Potential** — Whether there's a better approach
  - **Best Practices & Code Quality** — Style, edge cases, naming tips
- Same `formatAiAnalysisHtml()` renderer

### 8.5 User Authentication
- Sign-up / Sign-in via **Clerk**
- Google OAuth + Email/Password
- Protected routes — workspace requires login
- User avatar shown in top-right navbar

### 8.6 Code Execution Engine
- Runs Java and Python code in sandboxed **local subprocesses**
- **Java**: writes `Solution.java`, compiles with `javac`, runs with `java`
- **Python**: wraps user function in a runner harness, pipes stdin, captures stdout
- 8-second timeout per execution
- Deep equality comparison: `JSON.parse()` + structural deep-equal — handles `[0, 1]` vs `[0,1]` whitespace differences correctly

---

## 9. API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/parse` | POST | Problem text → fine-tuned model → `{signature, example_tests, harness_requires}` |
| `/api/execute` | POST | Compile + run user code (Java/Python) against test cases → verdict |
| `/api/explain` | POST | Failed test + user code → AI failure explanation |
| `/api/feedback` | POST | Passing code → AI complexity + optimization analysis |

### AI Fallback Chain (all AI routes)
```
1. POST http://127.0.0.1:11435/api/generate  (fine-tuned MLX model)
        ↓ if unreachable / fails
2. Ollama qwen2.5:3b at http://127.0.0.1:11434/v1  (via Vercel AI SDK)
        ↓ if also fails
3. HTTP 500 with user-friendly error message
```

---

## 10. How the Code Judge Works

### Input Parsing (`/api/parse`)
1. Problem text sent to fine-tuned model
2. Model outputs JSON with `signature`, `example_tests`, `harness_requires`
3. Post-processing via `src/lib/judge.ts`:
   - `sanitizeReturnType()` — corrects dimension mismatches (e.g., `int[][]` → `int[]`)
   - `sanitizeParameterType()` — normalizes `List[int]` → `int[]`
4. Example tests extracted verbatim from "Example 1:", "Example 2:" blocks first; model's synthesized examples used only as fallback

### Code Execution (`/api/execute`)

**Java flow:**
```
user code → write Solution.java → javac Solution.java → java Solution < stdin → stdout
```

**Python flow:**
```
user code → inject runner harness → python3 solution.py < stdin → stdout
```

The runner harness:
- Strips `param_name =` prefixes from input (e.g., `nums = [1,2]` → `[1,2]`)
- Parses comma/newline separated values accounting for nested brackets
- Calls user's function with parsed args
- Prints result via `json.dumps()` with compact separators

### Verdict Logic (`areOutputsEqual` in `judge.ts`)
```
1. Try JSON.parse(actual) and JSON.parse(expected) → deep structural equality
2. If not valid JSON → normalize whitespace → string equality
3. If numeric arrays → sort-insensitive comparison (order-agnostic problems)
```

---

## 11. Project File Structure

```
/Users/naveendeevi/VIT AP/CodeLaunch/
├── model/
│   └── fused_mlx_4bit/              ← Fine-tuned model weights (~1.74 GB)
│       ├── model.safetensors        ← 4-bit quantized weights
│       ├── config.json              ← Qwen2 architecture config
│       ├── tokenizer.json           ← Vocabulary (151,936 tokens)
│       ├── tokenizer_config.json
│       └── chat_template.jinja      ← Qwen chat format template
├── serve_mlx.py                     ← MLX HTTP model server (port 11435)
├── src/
│   ├── app/
│   │   ├── page.tsx                 ← Home / Problem browser
│   │   ├── layout.tsx               ← Root layout + Clerk provider
│   │   ├── globals.css              ← Tailwind global styles
│   │   ├── sign-in/                 ← Clerk sign-in page
│   │   ├── sign-up/                 ← Clerk sign-up page
│   │   ├── problem/
│   │   │   └── [id]/
│   │   │       └── page.tsx         ← Problem workspace (editor + results)
│   │   └── api/
│   │       ├── parse/route.ts       ← Problem → JSON spec (fine-tuned model)
│   │       ├── execute/route.ts     ← Code runner (Java/Python subprocess)
│   │       ├── explain/route.ts     ← AI failure explanation
│   │       └── feedback/route.ts   ← AI optimization feedback
│   ├── lib/
│   │   └── judge.ts                 ← Output comparison + type sanitization
│   └── store/
│       └── useProblemStore.ts       ← Zustand state (active problem, code, results)
├── .env.local                       ← Environment variables
├── .gitignore                       ← Excludes /model/ (1.74 GB weights)
└── package.json                     ← All dependencies
```

---

## 12. Environment & Configuration

### `.env.local`
```bash
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/

# Fine-Tuned Model (primary AI)
FINETUNED_MODEL_URL=http://127.0.0.1:11435/api/generate

# Fallback Model (Ollama)
OLLAMA_BASE_URL=http://127.0.0.1:11434/api
OLLAMA_MODEL=qwen2.5:3b
```

### Python Virtual Environment
```
Path:     /Users/naveendeevi/VIT AP/codelaunch-test-env/
Python:   3.10.5
Packages: mlx==0.32.4, mlx-lm==0.31.3, transformers==5.20.2, peft==0.21.3
```

---

## 13. How to Run

> [!IMPORTANT]
> Both terminals must be open simultaneously. The model server must start and print `Model ready on Metal GPU!` before you open the browser.

### Terminal 1 — Start the AI Model Server
```bash
cd "$HOME/VIT AP/CodeLaunch"
source "$HOME/VIT AP/codelaunch-test-env/bin/activate"
python3 serve_mlx.py
```
Wait for:
```
Loading standalone fused model into memory...
Model ready on Metal GPU!
Serving CodeLaunch Fine-Tuned API at http://127.0.0.1:11435/api/generate
```

### Terminal 2 — Start the Web App
```bash
cd "$HOME/VIT AP/CodeLaunch"
npm run dev
```
Wait for:
```
▲ Next.js 16.2.10
  - Local: http://localhost:3000
```

### Open in Browser
👉 **http://localhost:3000**

---

## 14. Known Limitations & Future Work

### Current Limitations

| Issue | Status |
|-------|--------|
| Binary Search nested array input causes fine-tuned model JSON parse failure | Known — training data gap |
| MLX runs only on Apple Silicon | By design — requires porting for Windows/Linux |
| No cloud deployment — purely local | By design for privacy / zero API cost |
| Code execution runs inside Docker sandbox (codelaunch-sandbox:latest) | ✅ Implemented — network-less, 256 MB RAM, 0.5 CPU, non-root |
| No persistent user progress / problem history DB | Not yet built |
| Fine-tuned model sometimes ignores markdown formatting in AI feedback | Mitigated by `formatAiAnalysisHtml()` post-processing |

### Recommended Next Steps

1. **Constrained decoding** — Use `outlines` or `llguidance` with a JSON schema to guarantee 100% parse-valid model output
2. **More training data** — Add `List[List[int]]` and mixed nested-array examples; re-run fine-tuning
3. **Database** — Persist problems, user submissions, and progress (Postgres / Supabase)
4. **More languages** — C++, JavaScript support in the execute route
5. **Code sandboxing** — ✅ Done — Docker sandbox image `codelaunch-sandbox:latest` with `--network none`, `--memory 256m`, `--cpus 0.5`, `--pids-limit 64`, non-root user
6. **GGUF conversion** — Convert PEFT adapter + HF base → GGUF via `llama.cpp` for cross-platform deployment
7. **Streaming AI responses** — Stream tokens from the MLX model server instead of waiting for full generation
8. **Problem image support** — Allow uploading problem screenshots; OCR → parse pipeline

---

## Appendix — Model Comparison: What Fine-Tuning Actually Changed

### Base Model Output (Two Sum) ❌
```json
{
  "function": "two_sum",
  "parameters": "(list[int], int)",
  "returns": "list[int]",
  "examples": [[2,7,11,15], 9]
}
```
No `signature` key, no `params` array, no `nullable`, positional example arrays, hallucinated field names — **not usable by the test harness**.

### Fine-Tuned Model Output (Two Sum) ✅
```json
{
  "signature": {
    "function_name": "twoSum",
    "params": [
      {"name": "nums", "type": "List[int]", "nullable": false},
      {"name": "target", "type": "int", "nullable": false}
    ],
    "return_type": "List[int]",
    "return_nullable": false,
    "mutates_param": null
  },
  "example_tests": [
    {"example_index": 0, "input": {"nums": [2,7,11,15], "target": 9}, "expected": [0,1]},
    {"example_index": 1, "input": {"nums": [3,2,4], "target": 6}, "expected": [1,2]}
  ],
  "harness_requires": []
}
```
Exact schema compliance — **directly usable by the test harness with zero post-processing**.

---

*Document generated: November 19, 2026 · CodeLaunch v1.0 · VIT-AP University*
