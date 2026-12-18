# Idea: Confidence-Gated Replay for Continual Image Classification

*(Fictional example study, for trying out Paper Orchestrator. Not a real result.)*

## Problem Statement
Continual learning systems forget earlier classes when trained on new ones. Replay methods store a small buffer of past examples, but they usually fill it with randomly chosen samples, which wastes capacity on easy examples the model already handles well.

## Core Hypothesis
Examples on which the model is *uncertain but not wrong* carry the most information about the decision boundary. If we gate buffer insertion on prediction confidence (keep samples whose softmax confidence falls in a middle band), a fixed-size buffer preserves old-task accuracy better than random selection.

## Proposed Method: ConGate
1. After each mini-batch, compute the softmax confidence of the true class for every sample.
2. Insert a sample into the buffer only if its confidence lies in [0.3, 0.7]. Very low confidence samples are likely noisy; very high confidence samples are redundant.
3. When the buffer is full, evict the entry with the highest current confidence.
4. Replay buffer samples with a distillation loss against the logits recorded at insertion time.

## Contributions
- A simple, hyperparameter-light buffer selection rule for rehearsal-based continual learning.
- Evidence on split image benchmarks that ConGate beats random and reservoir selection at small buffer sizes.
- An ablation showing both the confidence band and the distillation term matter.

## Target Venue
Computer vision conference (CVPR-style).
