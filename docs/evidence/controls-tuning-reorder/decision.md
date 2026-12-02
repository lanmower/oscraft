# REORDER_S tuning decision (2026-12-02)

Candidate: hero_run.js REORDER_S 0.25 -> 0.125, measured with the lag probe (scripts/witness/controls-lag.mjs), 12 trials per motion and arm, in the tuning window (/workspace/tmp/oscraft/controls/tuning-result.txt).

Rule: adopt only if every motion is no worse at p50.

| motion | base p50 | tuned p50 | base p90 | tuned p90 | verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| arrows, prediction off | 11.3 | 34.9 | 47.9 | 45.6 | worse at p50 |
| stick, prediction off | 65.8 | 63.8 | 132.5 | 100.7 | no worse |
| arrows, prediction on | 74.4 | 73.1 | 135.4 | 147.1 | no worse at p50 |
| stick, prediction on | 104.3 | 72.5 | 133.3 | 164.0 | no worse at p50 |

Decision: not adopted. The arrow motion with prediction off is worse at p50 (11.3 to 34.9 ms), so REORDER_S stays 0.25. The stick improves at p50 with prediction on (104.3 to 72.5 ms), but its p90 gets worse, and the rule covers p50 only.

Caveat: the probe runs on swiftshader, where frames take over 100 ms, so every p50 is quantised to frame times. Twelve trials per arm are too few to separate the arrow regression from that noise. A second run with the arm order randomised would be needed before the candidate could be reconsidered.

Raw runs: lag-base-reorder-0.25.json and lag-tuned-reorder-0.125.json in this directory. Summary: decision.json.
