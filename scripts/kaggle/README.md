# Kaggle test tools (standalone — not part of the app)
Experimental TTS trials, run by hand on Kaggle's free GPU. Nothing here is imported by the app.
- `zahla_voxcpm2_phase1.py` / `ZAHLA_VoxCPM2_Phase1.ipynb`: one cell, 4 Emirati/Gulf voices x 3 candidates = 12 clips, no Whisper, saves after each clip, stops (no auto retry) on model-load failure or insufficient GPU-0 memory.
- `ZAHLA_VoxCPM2_Kaggle_Trial.ipynb`: the larger multi-stage trial (styles, pronunciation, consistency, optional ASR) for later phases.
Voices are designed from text; nobody is cloned; no personal recordings. Outputs (audio, zips, weights) are never committed.
