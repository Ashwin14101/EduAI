# Educational Datasets for EduAI

## Knowledge Tracing & Student Modeling

### ASSISTments 2009-2010 (Primary Benchmark)
- **Source**: [IEEE DataPort](https://ieee-dataport.org/documents/assistments-dataset-2009-2010)
- **Format**: CSV / SQLite
- **Size**: ~300K student interactions
- **Use**: BKT/DKT benchmarking, mastery prediction
- **Columns**: user_id, skill_id, correct, timestamp, problem_id

### FoundationalASSIST (2026)
- **Source**: [arXiv:2602.00070](https://arxiv.org/html/2602.00070v1)
- **Description**: Enhanced ASSISTments with LLM-ready features
- **Use**: Modern knowledge tracing with LLMs

### EduData Repository
- **Source**: [GitHub: bigdata-ustc/EduData](https://github.com/bigdata-ustc/EduData)
- **Datasets**: ASSISTments, Junyi, Synthetic, MathDial, Bridge
- **Tools**: CLI converters to JSON sequence format for DKT/TKT

### Kaggle Education Datasets
- **Source**: [Kaggle Education](https://www.kaggle.com/datasets?tags=11105-Education)
- **Key Datasets**:
  - ASSISTments 2009-2010
  - KDD Cup 2010 Educational Data
  - MOOC interaction datasets
  - Student performance datasets

## YouTube Educational Channel Data

### YouTube 2025 Channels Dataset
- **Source**: [Kaggle: xtitanixx/youtube-2025-channels](https://www.kaggle.com/datasets/xtitanixx/youtube-2025-channels)
- **Size**: 15K+ channels with metadata
- **Fields**: channel_id, title, subscribers, views, videos, category, country

### YouTube Educational Video Metadata
- **Source**: [Kaggle: harshithgupta/youtubes-channels-dataset](https://www.kaggle.com/datasets/harshithgupta/youtubes-channels-dataset)
- **Use**: Trending educational content analysis

### YouTube-8M Dataset
- **Source**: Google Research
- **Size**: 8M videos, 4800 visual entities
- **Educational subset**: Available for research

## Teaching Style & Persona Datasets

### Teaching Style Classification (COPUS)
- **Source**: [PMC: PMC6889841](https://pmc.ncbi.nlm.nih.gov/articles/PMC6889841)
- **Styles**: Didactic, Interactive Lecture, Student-Centered
- **Use**: Map personas to evidence-based teaching styles

### Educational Video Analysis (Springer)
- **Source**: [ScienceDirect](https://www.sciencedirect.com/science/article/pii/S2405844024008879)
- **Focus**: STEM YouTube channel educational quality metrics

### Chemistry YouTube Channels (2005-2023)
- **Source**: [PMC: PMC11774589](https://pmc.ncbi.nlm.nih.gov/articles/PMC11774589)
- **Size**: 1600+ channels analyzed
- **Use**: Teaching style patterns in STEM

## AI Tutor Benchmarks

### MathTutorBench
- **Source**: [arXiv:2502.18940](https://arxiv.org/abs/2502.18940)
- **Datasets**: Bridge (700 snippets), MathDial (thousands of dialogues)
- **Use**: Evaluate tutoring capabilities of LLMs

### TutorBench
- **Source**: [arXiv:2510.xxxxx](https://arxiv.org/abs/2510.xxxxx)
- **Size**: 1,490 samples curated by human experts
- **Use**: Core tutoring skills evaluation

### EduAgentBench
- **Source**: [Hugging Face](https://huggingface.co/datasets/eduagentbench/eduagentbench)
- **Size**: 150 tasks for AI tutor agent evaluation
- **Capabilities**: Pedagogical judgment, multi-turn tutoring, Canvas workflows

### TeachLM Corpus
- **Description**: Large-scale teaching dialogue corpus
- **Use**: Train/evaluate teaching-style models

## Implementation Notes for EduAI

### For BKT Calibration (A2)
```python
# Load ASSISTments for BKT parameter estimation
# python -c "
# import pandas as pd
# df = pd.read_csv('data/datasets/assistments_2009.csv')
# # Estimate p_init, p_transit, p_slip, p_guess per skill
# "
```

### For Persona-Style Mapping
```python
# Map YouTube educator styles to EduAI personas:
# 3Blue1Brown -> intuition_storyteller (visual, intuition-first)
# Khan Academy -> step_by_step_proctor (procedural, mastery-based)
# Professor Leonard -> formal_proof_mathematician (rigorous, theorem-driven)
# CrashCourse -> socratic_coach (broad, engaging, questioning)
# Steve Mattera -> confused_junior (role-reversal, peer tutoring)
```

### For YouTube Channel Analysis
```python
# Use YouTube 2025 dataset to:
# 1. Identify top educational channels per subject
# 2. Analyze teaching style metadata (video length, engagement, format)
# 3. Map to EduAI persona taxonomy
```

## Download Commands (when ready)

```bash
# ASSISTments (requires IEEE DataPort account)
# Manual download from https://ieee-dataport.org/documents/assistments-dataset-2009-2010

# Kaggle datasets (requires kaggle CLI)
# kaggle datasets download -d xtitanixx/youtube-2025-channels
# kaggle datasets download -d harshithgupta/youtubes-channels-dataset

# EduData (via pip)
# pip install edudata
# edudata download assistments2009
# edudata download junyi
```

## Next Steps

1. **Download ASSISTments** for BKT offline benchmarking
2. **Add YouTube educator metadata** to persona registry
3. **Create teaching style classifier** using COPUS framework
4. **Benchmark personas** against MathTutorBench/TutorBench