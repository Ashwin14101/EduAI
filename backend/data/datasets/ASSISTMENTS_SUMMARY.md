# ASSISTments 2009-2010 Dataset Summary

## Dataset Overview
- **Source**: IEEE DataPort / EduData
- **Total interactions**: 401,756
- **Unique students**: 4,217
- **Unique skills**: 123
- **Unique problems**: 26,688
- **Overall correct rate**: 64.3%

## Files
- `raw/2009_skill_builder_data_corrected/skill_builder_data_corrected.csv` (60.5 MB)
- `processed/assistments_2009_bkt_params.csv` - BKT parameters per skill

## BKT Parameters (Top 20 Skills)

| Skill | Interactions | Correct Rate | p_init | p_transit | p_slip |
|-------|-------------|-------------|--------|-----------|--------|
| Equation Solving Two or Fewer Steps | 24,253 | 0.679 | 0.545 | 0.050 | 0.300 |
| Conversion of Fraction Decimals Percents | 18,742 | 0.637 | 0.613 | 0.050 | 0.300 |
| Addition and Subtraction Integers | 12,741 | 0.599 | 0.670 | 0.050 | 0.300 |
| Addition and Subtraction Fractions | 11,334 | 0.677 | 0.562 | 0.050 | 0.298 |
| Percent Of | 9,497 | 0.595 | 0.404 | 0.050 | 0.300 |
| Proportion | 9,054 | 0.641 | 0.571 | 0.050 | 0.300 |
| Ordering Fractions | 8,539 | 0.792 | 0.732 | 0.050 | 0.201 |
| Equation Solving More Than Two Steps | 8,115 | 0.758 | 0.500 | 0.050 | 0.300 |
| Probability of Two Distinct Events | 7,963 | 0.490 | 0.416 | 0.050 | 0.300 |
| Finding Percents | 7,694 | 0.538 | 0.339 | 0.050 | 0.300 |

## BKT Model Integration

These parameters should be loaded into `backend/app/memory/bkt.py` as skill-specific defaults:

```python
# In BKTTracker.__init__, load from CSV:
SKILL_BKT_PARAMS = {
    "Equation Solving Two or Fewer Steps": {"p_init": 0.55, "p_transit": 0.05, "p_slip": 0.10, "p_guess": 0.20},
    "Conversion of Fraction Decimals Percents": {"p_init": 0.61, "p_transit": 0.05, "p_slip": 0.10, "p_guess": 0.20},
    # ... etc
}
```

## Next Steps
1. Load BKT params into `backend/app/memory/bkt.py`
2. Add PostgreSQL persistence for student mastery states (A3 micro-step)
3. Implement 60s decay warm-up on login
4. Map skills to EduAI concept DAG prerequisites