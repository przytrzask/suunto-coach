# @rat-stack/fit

The `WorkoutFiles` adapter. It turns a dated planned session into a FIT workout file, and a list of files into an uncompressed ("stored") ZIP.

| Ours | FIT `workout_step` |
| --- | --- |
| `Time { seconds }` | `durationType: time`, value in ms |
| `Distance { meters }` | `durationType: distance`, value in cm |
| `UntilLap` | `durationType: open` (lap button ends the step) |
| `Repeat { times, steps }` | the steps, then `repeatUntilStepsCmplt` pointing at the first one, `targetValue: times` |
| `Power { low, high }` | `targetType: power`, custom range in % FTP, at most 999 (1000 and up means watts) |
| `HeartRate { low, high }` | `targetType: heartRate`, custom range in % max HR, at most 99 (100 and up means bpm) |
| `Speed`, `Effort` | `targetType: open`; the range or label goes in the step name and notes |
| intent | `intensity`: warmup, active, recovery, cooldown, rest |

Sports: run → running, trail-run → running/trail, ride → cycling, swim → swimming/lapSwimming, strength → training/strengthTraining, other → generic. File names are `YYYY-MM-DD <title>.fit` in ASCII; the ZIP renames a repeated name to `… 2.fit`.

`timeCreated` is the session date and `serialNumber` is a hash of the session id, so a session always encodes to the same bytes and two sessions on one day never share a FIT file id.

## License

`@garmin/fitsdk` `21.222.0` ships under Garmin's Flexible and Interoperable Data Transfer (FIT) Protocol License (`node_modules/@garmin/fitsdk/LICENSE.txt`), not an OSI license. The owner signed off on it on 2026-11-28. The ZIP writer and CRC-32 are our own.
