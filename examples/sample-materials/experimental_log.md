# Experimental Log: ConGate (fictional data)

## Setup
- Benchmarks: Split-CIFAR-100 (10 tasks of 10 classes), Split-TinyImageNet (10 tasks of 20 classes).
- Backbone: ResNet-18, trained from scratch, SGD, lr 0.03, batch size 32, 50 epochs per task.
- Buffer sizes: 200 and 500 samples. All results are mean over 5 seeds.
- Metric: average accuracy over all tasks after the final task (higher is better) and average forgetting (lower is better).
- Baselines: Fine-tuning (no replay), Random replay, Reservoir sampling, ER-ACE.
- Hardware: single GPU; one full Split-CIFAR-100 run takes about 40 minutes.

## Main Results (Split-CIFAR-100, final average accuracy %)

| Method | Buffer 200 | Buffer 500 |
|---|---|---|
| Fine-tuning | 8.9 | 8.9 |
| Random replay | 24.1 | 33.6 |
| Reservoir | 25.3 | 34.2 |
| ER-ACE | 29.8 | 38.5 |
| ConGate (ours) | **33.4** | **41.7** |

## Split-TinyImageNet (final average accuracy %)

| Method | Buffer 200 | Buffer 500 |
|---|---|---|
| Random replay | 9.7 | 13.8 |
| Reservoir | 10.2 | 14.1 |
| ER-ACE | 12.6 | 17.0 |
| ConGate (ours) | **14.9** | **19.3** |

## Forgetting (Split-CIFAR-100, buffer 500, lower is better)
Random 41.2, Reservoir 39.8, ER-ACE 31.5, ConGate 26.9.

## Ablation (Split-CIFAR-100, buffer 200)

| Variant | Accuracy |
|---|---|
| Full ConGate | 33.4 |
| Without distillation loss | 30.1 |
| Band [0.0, 1.0] (no gating) | 26.0 |
| Band [0.1, 0.9] | 30.8 |
| Band [0.3, 0.7] (default) | 33.4 |
| Band [0.4, 0.6] | 31.9 |
| Evict lowest confidence instead of highest | 29.2 |

## Observations
- Gains over Reservoir are largest for the small buffer (+8.1 points at 200 on CIFAR-100).
- Too narrow a band starves the buffer early in training; too wide approaches random selection.
- Overhead of confidence computation is under 2% of training time.
- Limitation: tested only on image classification with a ResNet-18; no pretrained backbones.
- Figure ideas: accuracy vs. buffer size curve; histogram of buffer-sample confidences; bar chart of the ablation.
