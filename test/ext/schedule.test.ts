import { scheduleLabel } from "../../src/ext/wa/schedule";

test.each([
  ["* * * * *", "a cada minuto"],
  ["*/5 * * * *", "a cada 5 min"],
  ["0,15,30,45 * * * *", "a cada 15 min"],
  ["4,19,34,49 * * * *", "a cada 15 min"],
  ["5,15,25,35,45,55 * * * *", "a cada 10 min"],
  ["4,34 * * * *", "a cada 30 min"],
  ["27 * * * *", "a cada hora (min 27)"],
  ["0 */2 * * *", "a cada 2 h"],
  ["7 */3 * * *", "a cada 3 h (min 07)"],
  ["12 7 * * *", "todo dia às 07:12"],
  ["10 6,12 * * *", "todo dia às 06:10 e 12:10"],
  ["30 8,17 * * *", "todo dia às 08:30 e 17:30"],
  ["0 10 * * 1", "toda segunda às 10:00"],
  ["0 9 * * 1,3,5", "seg, qua, sex às 09:00"],
  ["0 11 1 * *", "todo dia 1 às 11:00"],
  ["once at 2026-12-17 10:00", "uma vez, 17/12/2026 às 10:00"],
  ["3,7 * * * *", "nos min 03 e 07 de cada hora"],
  ["0 9 1 1 *", "0 9 1 1 *"],
  ["todo dia 09:00", "todo dia 09:00"],
])("%s → %s", (raw, label) => {
  expect(scheduleLabel(raw)).toBe(label);
});
