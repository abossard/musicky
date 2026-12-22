# How the sound map puts tracks near each other

Decision type: decided with options. We built each option and measured it on 931 tracks (December 2026).

**Decision:** features from the bar data, a t-SNE layout, and groups on the finished picture.

## The numbers

- **Version**: share of tracks that have a different version of the same song under their 10 nearest tracks. 254 tracks have one.
- **Genre**: share of the 10 nearest tracks that have the same genre tag. 710 tracks have a clear tag.

| Way | Version | Genre | Processor seconds |
|---|---|---|---|
| Chance | 0.035 | 0.114 | |
| Track descriptors, PCA | 0.169 | 0.163 | 0 |
| Track descriptors, t-SNE (prototype) | 0.335 | 0.231 | 2 |
| Timbre only, t-SNE | 0.335 | 0.197 | 2 |
| Bar data, PCA | 0.303 | 0.241 | 0 |
| Bar data without weights, t-SNE | 0.346 | 0.265 | 2 |
| **Bar data, t-SNE** | **0.343** | **0.285** | 3 |

- The bar data are: tempo, timbre of the loud bars, timbre of the quiet bars, change of the timbre from bar to bar, and stem levels in the loud bars.
- We set the weights on one half of the tracks and tested them on the other half. The genre value was 0.29 on the first half and 0.27 on the second.
- The differences in the column Version between the t-SNE rows are too small to decide. The genre value decides.

## The picture stays

A new map starts from the positions of the last one. An old track keeps its group. A group splits only when the library needs more groups. The picture has a width of 1.

| Added tracks | Median move | 90 % of the tracks move less than | Tracks that change group | Version | Genre |
|---|---|---|---|---|---|
| 2 % | 0.009 | 0.016 | 0 % | 0.350 | 0.282 |
| 10 % | 0.011 | 0.022 | 0 % | 0.335 | 0.281 |
| 30 % | 0.020 | 0.043 | 10 % (one group splits) | 0.343 | 0.267 |

A map without a start position moves tracks 0.03 (2 % added) to 0.14 (30 % added).

## Look at this again when

- the genre tags of the library get better: one quarter of the tracks has only "Electronic / Dance" or a similar tag
- the library has more than 5,000 tracks

Measure again: `uv run --project analysis python analysis/experiments/sound_map.py <copy of the analysis folder>`
