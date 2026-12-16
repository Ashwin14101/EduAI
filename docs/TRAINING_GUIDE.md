# EduAI training guide: teacher model, personas, voices and avatars

This guide is for training on Google Colab (or any GPU machine). It covers what to train, what not to
train, and exactly how to plug the result back into EduAI.

Library APIs change quickly. Every command below uses widely used, stable entry points, but **pin the
versions that work in your Colab session** (`pip freeze > requirements-colab.txt`) and re-check a
library's docs when a parameter name is rejected. Where something is version-sensitive, it is marked.

---

## 0. What to train, and what not to

| Part | Train it? | Why |
|---|---|---|
| **Teaching styles (personas)** | **No training needed to start.** | Five styles already ship (`backend/app/explainer/teaching_styles.py`): Patient teacher, Exam coach, Socratic guide, Storyteller, Professor. They change the prompt, so any good model follows them today. |
| **Teacher model (LLM)** | **Fine-tune when** you want a cheaper self-hosted model, a more reliable board format, or your own teaching voice. | A fine-tuned 7B to 8B model can follow the board format consistently and run on one GPU. It will **not** gain new subject knowledge from a few hundred lessons. |
| **Voice** | Optional. | Each style already has its own neural voice. Train a custom voice only with the speaker's written consent and a commercially licensed TTS. |
| **3D avatar** | **Design, don't train.** | A real-time web avatar is a 3D model with blendshapes. You design or buy it, then drop the `.glb` into the app (section 6). |
| **Photo-real video avatar** | Optional, for marketing videos. | Talking-head models make pre-recorded clips. They cannot answer live in the app. |

---

## 1. Collect training data (the data flywheel)

The model learns the **board lesson format**: a JSON object with `steps`, each step having `say` (what the
teacher says) and one `write` block. See `backend/training/data/seed_lessons.jsonl` for five complete,
checked examples, one per teaching style.

**Line format** (one lesson per line):

```json
{"prompt": "Solve 2x + 3 = 11", "level": "beginner", "teaching_style": "patient", "lesson": {"plan": "...", "steps": [...], "summary": "...", "next_subtopic": ""}}
```

Three ways to get lessons:

1. **Write them** (best quality). Start from the five seed lessons and write 20 to 50 more in the subjects you sell.
2. **Log real usage.** Set `EDUAI_LESSON_LOG=/path/lessons_log.jsonl` before starting the backend. Every finished
   lesson is appended with the prompt, level, style and the model's reply. No student id, notes or board ink
   are stored. Read the log, keep the good lessons, fix small mistakes, and copy `reply` into `lesson`.
   Tell students in your privacy notice that anonymised lessons may be used to improve the product.
3. **Generate with a strong model, then review.** Run the app with your best gateway model, collect lessons
   through the log, and review them by hand. Never train on unreviewed output.

**How much:** a few hundred reviewed lessons spread across all five styles and your main subjects is a
reasonable starting point for teaching format and style. Measure with section 4 and add data where it fails.

**Build the dataset** (from the repository root):

```bash
backend/.venv/bin/python -m backend.training.build_sft_dataset --input lessons.jsonl --train train.jsonl --eval eval.jsonl --eval-fraction 0.1
```

Every lesson is checked first (valid JSON, 3 to 24 steps, every step speaks, known block types, valid LaTeX,
heading first, and the style's markers: a `Practice` subheading for Exam coach, a `Q:` question for Socratic
guide). Rejected lines are listed with the reason. The output uses the **same system prompt and user prompt
the app sends at runtime**, so the model trains on exactly what it will see.

---

## 2. Fine-tune on Google Colab (QLoRA)

**Runtime:** Runtime → Change runtime type → GPU. A free T4 (16 GB) can train a 7B to 8B model in 4-bit with
LoRA; an L4 or A100 is much faster.

**Choose a base model and check its licence before you sell.** Examples of open-weight instruct models:

| Model | Licence (check the model card) |
|---|---|
| `Qwen/Qwen2.5-7B-Instruct` | Apache 2.0 |
| `mistralai/Mistral-7B-Instruct-v0.3` | Apache 2.0 |
| `meta-llama/Llama-3.1-8B-Instruct` | Llama 3.1 Community Licence (has its own commercial terms) |

**Cell 1, install** (pin versions after it works):

```python
!pip install -q -U transformers datasets peft trl bitsandbytes accelerate
```

**Cell 2, upload `train.jsonl` and `eval.jsonl`** with the Files panel, or from Drive:

```python
from google.colab import drive
drive.mount("/content/drive")
```

**Cell 3, train:**

```python
import torch
from datasets import load_dataset
from peft import LoraConfig
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer

BASE = "Qwen/Qwen2.5-7B-Instruct"
data = load_dataset("json", data_files={"train": "train.jsonl", "eval": "eval.jsonl"})
data = data.remove_columns(["meta"])  # keep only "messages"

tokenizer = AutoTokenizer.from_pretrained(BASE)
model = AutoModelForCausalLM.from_pretrained(
    BASE,
    quantization_config=BitsAndBytesConfig(
        load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16,
    ),
    device_map="auto",
)

peft_config = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, target_modules="all-linear", task_type="CAUSAL_LM")

args = SFTConfig(
    output_dir="eduai-teacher-lora",
    num_train_epochs=2,
    per_device_train_batch_size=1,
    gradient_accumulation_steps=8,
    learning_rate=2e-4,
    lr_scheduler_type="cosine",
    warmup_ratio=0.05,
    logging_steps=10,
    eval_strategy="epoch",
    save_strategy="epoch",
    bf16=torch.cuda.is_bf16_supported(),
    fp16=not torch.cuda.is_bf16_supported(),
    max_length=4096,  # version-sensitive: older TRL releases call this max_seq_length
)

trainer = SFTTrainer(
    model=model,
    args=args,
    train_dataset=data["train"],
    eval_dataset=data["eval"],
    peft_config=peft_config,
    processing_class=tokenizer,  # version-sensitive: older TRL releases call this tokenizer=
)
trainer.train()
trainer.save_model("eduai-teacher-lora")
```

Notes:

- The dataset's `messages` column is in the standard chat format, so the trainer applies the model's own chat template.
- If eval loss rises while train loss falls, you are overfitting: use fewer epochs or more data.
- On a T4 without bf16, use `fp16` as above. If you run out of memory, lower `max_length` to 3072.

**Cell 4, merge the adapter into a full model** (needs enough RAM; use a high-RAM runtime for 7B):

```python
from peft import AutoPeftModelForCausalLM
merged = AutoPeftModelForCausalLM.from_pretrained("eduai-teacher-lora", torch_dtype=torch.float16).merge_and_unload()
merged.save_pretrained("eduai-teacher-merged", safe_serialization=True)
tokenizer.save_pretrained("eduai-teacher-merged")
```

Copy `eduai-teacher-merged` (or just the small LoRA folder) to Google Drive or the Hugging Face Hub (private).

---

## 3. Serve the model and connect EduAI

EduAI talks to any **OpenAI-compatible** endpoint. Two common options:

**Option A, vLLM on a GPU machine:**

```bash
pip install vllm
vllm serve ./eduai-teacher-merged --served-model-name eduai-teacher --port 8001
```

**Option B, llama.cpp on a CPU or small GPU** (convert to GGUF, then quantise):

```bash
python convert_hf_to_gguf.py ./eduai-teacher-merged --outfile eduai-teacher-f16.gguf
./llama-quantize eduai-teacher-f16.gguf eduai-teacher-q4_k_m.gguf Q4_K_M
./llama-server -m eduai-teacher-q4_k_m.gguf --port 8001
```

(Script and binary names are from the llama.cpp repository and have been renamed before; check its README.)

**Point EduAI at it** (in the backend's `.env`):

```bash
OMNIROUTE_BASE_URL=http://127.0.0.1:8001/v1
OMNIROUTE_CHAT_MODEL=eduai-teacher
OMNIROUTE_REASONING_MODEL=eduai-teacher
OMNIROUTE_API_KEY=
```

Restart the backend. The board, lectures and follow-ups now use your model.

---

## 4. Evaluate before you ship

Run the same test prompts against the base model and the fine-tuned model:

```bash
backend/.venv/bin/python -m backend.training.eval_board_model --base-url http://127.0.0.1:8001/v1 --model eduai-teacher --cases backend/training/data/eval_cases.jsonl --report finetuned.json
```

It prints PASS/FAIL, a 0 to 1 score and the response time per prompt, then writes a JSON report with the full
replies and the exact rule each failed reply broke.

**Ship only if** the fine-tuned model passes at least as many cases as the base model, its mean score is not
lower, and a person has read 10 of its lessons in the app (correct maths, clear explanations, right style).
Add your own cases to `eval_cases.jsonl` for every subject you sell.

---

## 5. Voices for each teaching style

**No training (current setup):** each style has its own neural voice (`voice` in `teaching_styles.py`), served
by `edge-tts` through `/api/v1/voice/speak`. If a voice is unavailable, the app falls back to the browser's
built-in speech. `edge-tts` uses Microsoft's online speech service; check its terms before selling.

**Custom voice (optional):**

1. Get **written consent** from the speaker for training and commercial use (required by the project's DPDP rules).
2. Record 1 to 2 hours of clean, single-speaker audio with matching transcripts.
3. Choose a TTS model whose **code and weights both allow commercial use**. For example, Coqui XTTS-v2's model
   licence (CPML) does **not** allow commercial use, so it is unsuitable for a product you sell.
4. Fine-tune on Colab following that project's own training guide, export the model, and serve it behind an
   HTTP endpoint.
5. Point `/api/v1/voice/speak` at your endpoint (a small backend change: return `audio_data_url` and, if
   possible, word timings, in the same shape as today).

---

## 6. Avatars

### 6a. Real-time 3D avatar (recommended for the app)

EduAI loads any `.glb` avatar and animates it from the voice: the mouth opens with speech energy, the eyes
blink, it smiles slightly while speaking, and the head nods and tilts. Supported blendshape (morph target)
names include:

| Purpose | Names it looks for |
|---|---|
| Mouth | `jawOpen` (ARKit), `viseme_aa` (Oculus visemes), `mouthOpen`, `Fcl_MTH_A` (VRoid), `A` |
| Blink | `eyeBlinkLeft` + `eyeBlinkRight` (ARKit), `eyesClosed`, `Fcl_EYE_Close` (VRoid), `Blink` |
| Smile | `mouthSmile`, `mouthSmileLeft`, `mouthSmileRight` |
| Head | a bone or node whose name contains `Head` |

**Ways to make one:**

1. **VRoid Studio** (free desktop app): design an anime-style teacher, export VRM. A VRM file is glTF binary, so
   rename it to `.glb`; its mouth and blink shapes (`Fcl_MTH_A`, `Fcl_EYE_Close`) are supported.
2. **Blender** (free): model or import a character, add shape keys named `jawOpen`, `eyeBlinkLeft`,
   `eyeBlinkRight` and `mouthSmile`, name the head bone `Head`, then File → Export → glTF 2.0 (.glb) with
   shape keys enabled.
3. **Avatar services** (Ready Player Me, Avaturn and similar): export a `.glb` with ARKit blendshapes or Oculus
   visemes if the service offers it. Check that the service is still available and that its licence allows
   commercial use.

**Optimise** large files (textures are usually the size problem):

```bash
npx @gltf-transform/cli optimize teacher.glb teacher-opt.glb --texture-compress webp
```

**Install it in EduAI:**

1. Copy the file to `frontend/public/avatars/teacher.glb`.
2. Build with the URL set: `NEXT_PUBLIC_AVATAR_URL=/avatars/teacher.glb npm --prefix frontend run build`
3. Start the frontend. The teacher tile shows your avatar. If the file fails to load, the built-in figure is used.

Keep the file under about 5 MB so the Learn page stays fast. If the avatar looks like a real person, get that
person's written consent.

### 6b. Photo-real talking-head video (for marketing)

Open-source talking-head and lip-sync models can turn one photo plus an audio track into a video, and many have
Colab notebooks. Use them for a product trailer or course intro, not inside the live app (they render offline,
not in real time). Before you use one: check that the model's licence allows commercial use, use only a face you
have written consent for, and label generated video as AI-generated.

---

## 7. Release checklist

- [ ] Dataset reviewed by a person; no student personal data in it.
- [ ] Base-model and voice licences allow commercial use.
- [ ] `eval_board_model` report saved for the base and fine-tuned model; fine-tuned is not worse.
- [ ] 10 lessons read in the app, in every teaching style.
- [ ] Avatar file under about 5 MB, consent on file if it resembles a real person.
- [ ] `EDUAI_LESSON_LOG` disclosed in the privacy notice, or turned off.
