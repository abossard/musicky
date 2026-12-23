# How the sound map puts tracks near each other

Decision type: decided with options. We built each option and measured it on 931 tracks (December 2026).

**Decision:** features from the bar data and a t-SNE layout. Musicky makes no groups: the person organizes the library with tags ([curation](curation.md)).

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

A new map starts from the positions of the last one, also from a map of an older version. The picture has a width of 1.

| Added tracks | Median move | 90 % of the tracks move less than | Version | Genre |
|---|---|---|---|---|
| 2 % | 0.010 | 0.019 | 0.346 | 0.284 |
| 10 % | 0.011 | 0.023 | 0.362 | 0.286 |
| 30 % | 0.020 | 0.046 | 0.339 | 0.267 |

A map without a start position moves tracks 0.03 (2 % added) to 0.14 (30 % added).

## Sounds like

"Sounds like" and "Suggest a group" do not use the picture. They use the direct distance of the `sounds` in the map document: 41 numbers for each track, without tempo (December 2026, the same 931 tracks).

| Way | Version | Genre |
|---|---|---|
| Chance | 0.035 | 0.114 |
| The picture | 0.343 | 0.285 |
| **Sounds, direct distance** | **0.366** | **0.236** |
| The same, numbers not rounded | 0.374 | 0.234 |
| All weights 1, not rounded | 0.374 | 0.233 |
| Half weight for the change of the timbre, not rounded | 0.358 | 0.232 |
| More weight for the loud timbre and the stems, not rounded | 0.358 | 0.234 |
| With tempo, not rounded | 0.366 | 0.279 |

- The direct distance finds another version of a song more often than the picture does.
- Its genre value is lower because it has no tempo. With tempo, it is almost the value of the picture. Tempo is left out on purpose: it is a fact on each line and hides nothing.
- No variant of the weights is clearly better, so the sounds have the weights of the picture.
- The limits for the reasons and for a group are in `app/core/similar.ts`, with the values that they come from.

## Look at this again when

- the genre tags of the library get better: one quarter of the tracks has only "Electronic / Dance" or a similar tag
- the library has more than 5,000 tracks

Measure again: `uv run --project analysis python analysis/experiments/sound_map.py <copy of the analysis folder>`
