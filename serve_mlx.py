import os
import json
from http.server import HTTPServer, BaseHTTPRequestHandler
from mlx_lm import load, generate
from mlx_lm.sample_utils import make_sampler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "model", "fused_mlx_4bit")
print("Loading standalone fused model into memory...")
model, tokenizer = load(MODEL_PATH)
print("Model ready on Metal GPU!")

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/v1/chat/completions" or self.path == "/api/generate":
            length = int(self.headers.get("content-length", 0))
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            
            # Extract prompt or messages
            messages = body.get("messages", [])
            if not messages and "prompt" in body:
                messages = [
                    {"role": "system", "content": "You convert a programming problem into a structured JSON specification. Return only one JSON object with keys \"signature\", \"example_tests\" and \"harness_requires\". Do not write code, explanations or markdown."},
                    {"role": "user", "content": body["prompt"]}
                ]
            
            prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
            max_tokens = body.get("max_tokens", 1024)
            temp = body.get("temperature", 0.0)
            
            output = generate(
		    model,
		    tokenizer,
		    prompt=prompt,
		    max_tokens=max_tokens,
		    sampler=make_sampler(temp=temp),
		    verbose=False
	    )
            resp_data = {
                "response": output,
                "model": "codelaunch-3b-fused"
            }
            
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(resp_data).encode("utf-8"))
        else:
            self.send_response(404)
            self.end_headers()

if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 11435), Handler)
    print("Serving CodeLaunch Fine-Tuned API at http://127.0.0.1:11435/api/generate")
    server.serve_forever()
